'use strict';

globalThis.FinanceHubLedger = (() => {
 const centsOK = value => Number.isSafeInteger(value) && value >= 0;
 const invoiceKind = doc => doc.invoice?.meta?.kind || 'Rechnung';
 const creditKind = doc => invoiceKind(doc) === 'Gutschrift / Erstattung';
 const payableKind = doc => ['Rechnung','Kassenbon'].includes(invoiceKind(doc));
 const dateOK = value => FinanceHubCore.isoDate(value);

 function addCents(a,b){
  const sum=a+b;
  if(!Number.isSafeInteger(sum))throw new RangeError('Summenbetrag zu groß');
  return sum;
 }

 function parseEuros(input){
  const value=String(input??'').trim();
  const match=value.match(/^(\d+)(?:[,.](\d{1,2}))?$/);
  if(!match)throw new RangeError('Eurobetrag mit höchstens zwei Nachkommastellen eingeben');
  const integer=match[1].replace(/^0+(?=\d)/,'');
  if(integer.length>14)throw new RangeError('Eurobetrag zu groß');
  const cents=BigInt(integer)*100n+BigInt((match[2]||'').padEnd(2,'0'));
  if(cents>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError('Eurobetrag zu groß');
  return Number(cents);
 }

 function installments(text, amount){
  if(!String(text??'').trim())return [];
  if(!centsOK(amount)||!amount)throw new RangeError('Für Raten wird ein Rechnungsbetrag benötigt');
  const seen=new Set(),plan=[];
  let sum=0;
  for(const line of String(text).trim().split(/\r?\n/)){
   if(!line.trim())continue;
   const parts=line.trim().split(';').map(part=>part.trim());
   if(parts.length!==2||!dateOK(parts[0])||seen.has(parts[0]))throw new RangeError('Ratentermine müssen gültig und eindeutig sein');
   const cents=parseEuros(parts[1]);
   if(!cents)throw new RangeError('Raten müssen größer als null sein');
   sum=addCents(sum,cents);seen.add(parts[0]);plan.push({date:parts[0],cents});
  }
  if(plan.length>120||sum!==amount)throw new RangeError('Bis zu 120 Raten, deren Summe dem Rechnungsbetrag entspricht');
  return plan.sort((a,b)=>a.date.localeCompare(b.date));
 }

 // Ledger rows are the cash source of truth. Credits allocated to an invoice are non-cash.
 function index(documents,rows){
  const byDoc=new Map(),credits=new Map(),byId=new Map(rows.map(row=>[row.id,row]));
  for(const row of rows){
   if(!row.documentId)continue;
   if(!byDoc.has(row.documentId))byDoc.set(row.documentId,[]);
   byDoc.get(row.documentId).push(row);
  }
  for(const doc of documents){
   if(!doc.creditFor||!creditKind(doc)||!centsOK(doc.creditAllocation)||!doc.creditAllocation)continue;
   if(!credits.has(doc.creditFor))credits.set(doc.creditFor,[]);
   credits.get(doc.creditFor).push(doc);
  }
  return {byDoc,credits,byId};
 }

 function settlement(doc, ledger){
  const i=doc.invoice||{},credit=creditKind(doc);
  const gross=centsOK(i.amount)?i.amount:0;
  const assigned=ledger.byDoc.get(doc.id)||[];
  const legacy=ledger.byId.get(i.bookingId);
  const rows=legacy&&!assigned.some(r=>r.id===legacy.id)&&!legacy.documentId
   ?[...assigned,legacy]:assigned;
  let cash=0,lastPayment='';
  for(const row of rows){
   if(row.type!==(credit?'in':'out')||!centsOK(row.cents)||!row.cents)continue;
   cash=addCents(cash,row.cents);
   if(row.date>lastPayment)lastPayment=row.date;
  }
  let applied=0;
  if(credit&&doc.creditFor)applied=centsOK(doc.creditAllocation)?doc.creditAllocation:0;
  else if(payableKind(doc)){
   for(const item of ledger.credits.get(doc.id)||[])applied=addCents(applied,item.creditAllocation);
  }
  const total=addCents(cash,applied);
  return {gross,cash,applied,total,remaining:Math.max(0,gross-total),over:Math.max(0,total-gross),lastPayment};
 }

 function pendingPayments(doc, ledger, today){
  const i=doc.invoice||{},s=settlement(doc,ledger);
  if(!s.remaining)return [];
  if(creditKind(doc)){
   if(i.status!=='open'||!dateOK(i.expectedRefund))return [];
   return [{date:i.expectedRefund>today?i.expectedRefund:today,cents:s.remaining}];
  }
  if(!payableKind(doc)||i.status!=='open')return [];
  let consumed=s.total;
  return (i.installments?.length?i.installments:[{date:i.due,cents:s.gross}]).flatMap(item=>{
   const offset=Math.min(consumed,item.cents);
   consumed-=offset;
   return item.cents>offset?[{date:dateOK(item.date)&&item.date>today?item.date:today,
    cents:-(item.cents-offset)}]:[];
  });
 }

 function updateStatuses(documents,rows){
  const ledger=index(documents,rows);
  return documents.map(doc=>{
   const i=doc.invoice;
   if(!i||!['open','paid'].includes(i.status)||(!payableKind(doc)&&!creditKind(doc)))return doc;
   const s=settlement(doc,ledger);
   if(s.over)throw new RangeError('Zahlungen oder Verrechnungen überschreiten den Belegbetrag');
   // Older paid documents can be historical notes without a cash link.
   if(i.status==='paid'&&!i.tracked&&!i.bookingId&&!s.total)return doc;
   const status=s.gross&&s.remaining===0?'paid':'open';
   const paidDate=status==='paid'?s.lastPayment:'';
   return status===i.status&&paidDate===i.paidDate?doc:{...doc,invoice:{...i,status,paidDate}};
  });
 }

 function validatePaymentRecords(documents,rows){
  const wanted=new Map(documents.map(doc=>[doc.id,doc]));
  for(const doc of documents){
   const invoice=doc.invoice||{},plan=invoice.installments;
   if(plan!==undefined){
    if(!Array.isArray(plan)||plan.length>120||(!payableKind(doc)&&plan.length))throw Error('Ungültiger Ratenplan');
    let sum=0,last='';
    for(const entry of plan){
     if(!entry||!dateOK(entry.date)||entry.date<=last||!centsOK(entry.cents)||!entry.cents)throw Error('Ungültige Rate');
     sum=addCents(sum,entry.cents);last=entry.date;
    }
    if(plan.length&&sum!==invoice.amount)throw Error('Ratensumme stimmt nicht mit Rechnungsbetrag überein');
   }
   if(invoice.expectedRefund&&(!creditKind(doc)||!dateOK(invoice.expectedRefund)))throw Error('Ungültiger Erstattungsplan');
   if(doc.creditFor){
    const target=wanted.get(doc.creditFor);
    if(!creditKind(doc)||!target||!payableKind(target)||!centsOK(doc.creditAllocation)||!doc.creditAllocation)
     throw Error('Ungültige Gutschriftverrechnung');
   }
   if(invoice.tracked&&(!centsOK(invoice.amount)||!invoice.amount))throw Error('Ungültiger Belegbetrag');
  }
  for(const row of rows){
   if(row.settlementKind&&row.documentId){
    const doc=wanted.get(row.documentId);
    if(!doc||row.settlementKind!==(creditKind(doc)?'refund':'payment')||row.type!==(creditKind(doc)?'in':'out'))
     throw Error('Ungültige Zahlungszuordnung');
   }
  }
  const ledger=index(documents,rows);
  for(const doc of documents){
   if((doc.invoice?.tracked||doc.creditFor||ledger.credits.has(doc.id))&&settlement(doc,ledger).over)
    throw Error('Überzahlung im Tresor');
  }
 }

 function paymentCandidate(row,doc,remaining,today){
  return row.type===(creditKind(doc)?'in':'out')&&centsOK(row.cents)&&row.cents>0&&row.cents<=remaining&&
   !row.documentId&&dateOK(row.date)&&row.date<=today;
 }

 function loanRemainders(loan,schedule,rows){
  const assigned=new Map();
  for(const row of rows){
   if(row.loanId!==loan.id||row.type!=='out'||!centsOK(row.cents)||!dateOK(row.loanDate)||!dateOK(row.date))continue;
   assigned.set(row.loanDate,addCents(assigned.get(row.loanDate)||0,row.cents));
  }
  return schedule.map(item=>{
   const planned=addCents(item.regular,item.extra),booked=assigned.get(item.date)||0;
   return {...item,planned,booked,remaining:Math.max(0,planned-booked)};
  });
 }

 function propertyMetrics(rows,property,year){
  const summary=FinanceHubCore.summarizeObject(rows,property.id,'property',year);
  let rent=0,refunds=0,debtService=0;
  const costs=Object.create(null);
  for(const row of rows){
   if(row.property!==property.id||!dateOK(row.date)||!row.date.startsWith(year+'-')||!centsOK(row.cents))continue;
   if(row.type==='in'){
    if(row.propertyCostType==='rent'||row.category==='Mieteinnahmen'&&!row.propertyCostType)
     rent=addCents(rent,row.cents);
    if(row.propertyCostType==='refund'||row.settlementKind==='refund')refunds=addCents(refunds,row.cents);
   }
   if(row.type==='out'){
    const type=row.loanId?'debt':row.propertyCostType==='operating'?'operating':
     row.propertyCostType==='maintenance'?'maintenance':row.propertyCostType==='acquisition'?'acquisition':'other';
    costs[type]=addCents(costs[type]||0,row.cents);
    if(type==='debt')debtService=addCents(debtService,row.cents);
   }
  }
  const basis=centsOK(property.cost)&&property.cost>0?property.cost:0;
  const equityCash=summary.net;
  const beforeDebt=addCents(equityCash,debtService);
  const valuation=(property.valuations||[]).filter(v=>dateOK(v.date)&&v.date<=year+'-12-31'&&centsOK(v.cents))
   .sort((a,b)=>b.date.localeCompare(a.date))[0]||null;
  return {...summary,rent,refunds,costs,debtService,valuation,beforeDebt,equityCash,
   grossYield:basis?rent/basis:null,cashYield:basis?equityCash/basis:null};
 }

 return Object.freeze({parseEuros,installments,creditKind,payableKind,index,settlement,pendingPayments,
  updateStatuses,validatePaymentRecords,paymentCandidate,loanRemainders,propertyMetrics});
})();
