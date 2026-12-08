'use strict';

globalThis.FinanceHubCore = (() => {
 const datePattern = /^\d{4}-\d{2}-\d{2}$/;

 function isoDate(value) {
  if (!datePattern.test(value || '')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
 }

 function addMonths(date, months) {
  if (!isoDate(date) || !Number.isInteger(months) || Math.abs(months) > 12000) {
   throw new RangeError('Ungültiger Monatstermin');
  }
  const [, month, day] = date.split('-').map(Number);
  const target = new Date(date + 'T00:00:00Z');
  target.setUTCDate(1);
  target.setUTCMonth(month - 1 + months);
  const end = new Date(target);
  end.setUTCMonth(target.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, end.getUTCDate()));
  const result = target.toISOString().slice(0, 10);
  if (!isoDate(result)) throw new RangeError('Monatstermin liegt außerhalb des Bereichs');
  return result;
 }

 function checkCents(value, label) {
  if (!Number.isSafeInteger(value)) throw new RangeError(label + ': ungültiger Cent-Betrag');
  return value;
 }

 function annuityPayment(principal, annualBps, term) {
  checkCents(principal,'Restschuld');
  if(principal<=0||principal>1e12||!Number.isInteger(annualBps)||annualBps<0||annualBps>10000||
     !Number.isInteger(term)||term<1||term>600)throw new RangeError('Ungültige Annuitätsparameter');
  const rate=annualBps/120000;
  const payment=rate===0?principal/term:principal*rate/-Math.expm1(-term*Math.log1p(rate));
  return Math.max(1,checkCents(Math.round(payment),'Annuität'));
 }

 function scheduleLoan({principal,annualBps,payment,start,extras=[],months=600,term,rateChanges=[],fixedUntil}) {
  checkCents(principal,'Restschuld');
  if(principal<=0||principal>1e12||!Number.isInteger(annualBps)||annualBps<0||annualBps>10000||
     !isoDate(start)||!Number.isInteger(months)||months<1||months>600||
     fixedUntil&&(!isoDate(fixedUntil)||fixedUntil<start)||
     term!==undefined&&(!Number.isInteger(term)||term<1||term>months))throw new RangeError('Ungültige Kreditparameter');
  let regularPayment=term===undefined?checkCents(payment,'Rate'):annuityPayment(principal,annualBps,term);
  if(regularPayment<=0)throw new RangeError('Ungültige Rate');
  const additional=new Map(),conditions=new Map();
  for(const {month,cents} of extras){
   if(!Number.isInteger(month)||month<1||month>months||!Number.isSafeInteger(cents)||cents<=0)
    throw new RangeError('Ungültige Sondertilgung');
   additional.set(month,checkCents((additional.get(month)||0)+cents,'Sondertilgung'));
  }
  for(const change of rateChanges){
   const {month,bps,term:nextTerm,payment:nextPayment}=change;
   if(!Number.isInteger(month)||month<2||month>months||conditions.has(month)||
      !Number.isInteger(bps)||bps<0||bps>10000||
      nextTerm!==undefined&&(!Number.isInteger(nextTerm)||nextTerm<1||month+nextTerm-1>months)||
      nextPayment!==undefined&&(!Number.isSafeInteger(nextPayment)||nextPayment<=0||nextTerm!==undefined))
    throw new RangeError('Ungültige Zinsänderung oder Anschlussfinanzierung');
   if(fixedUntil&&addMonths(start,month-1)<=fixedUntil)throw new RangeError('Zinswechsel liegt in der Zinsbindung');
   conditions.set(month,change);
  }
  const rows=[];
  let balance=principal,interestTotal=0,rate=annualBps,finalMonth=term;
  for(let month=1;month<=months&&balance>0;month++){
   const change=conditions.get(month);
   if(change){
    rate=change.bps;
    if(change.term!==undefined){
     regularPayment=annuityPayment(balance,rate,change.term);
     finalMonth=month+change.term-1;
    }else if(change.payment!==undefined){
     regularPayment=change.payment;
     finalMonth=undefined;
    }
   }
   const interest=Number((BigInt(balance)*BigInt(rate)+60000n)/120000n);
   const due=checkCents(balance+interest,'Offener Kreditbetrag');
   const regular=month===finalMonth?due:Math.min(due,regularPayment);
   const extra=Math.min(due-regular,additional.get(month)||0);
   balance=checkCents(due-regular-extra,'Restschuld');
   interestTotal=checkCents(interestTotal+interest,'Zinsen');
   rows.push({month,date:addMonths(start,month-1),interest,regular,extra,
    principalPaid:regular+extra-interest,balance,bps:rate});
  }
  return {rows,interestTotal,balance};
 }

 function monthDistance(from, to) {
  return (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + +to.slice(5, 7) - +from.slice(5, 7);
 }

 function contractAmounts(contract) {
  const changes = (contract.changes || []).filter(c => isoDate(c.date) && Number.isSafeInteger(c.cents) && c.cents >= 0);
  return changes.sort((a, b) => a.date.localeCompare(b.date));
 }

 const isPlannedLoan=loan=>!loan.inactive&&!loan.comparisonOnly;

 function forecast({start, months, opening, rules = [], contracts = [], docs = [], rows = [], credits = []}) {
  if (!isoDate(start) || ![12, 24, 60, 120, 240, 360].includes(months)) throw new RangeError('Ungültiger Prognosezeitraum');
  let balance = checkCents(opening, 'Startsaldo');
  const first = start.slice(0, 7) + '-01';
  const periods = Array.from({length: months}, (_, index) => ({
   month: addMonths(first, index).slice(0, 7), recurring: 0, contracts: 0, invoices: 0, loans: 0, booked: 0,
  }));
  function record(date, field, cents) {
   if (!isoDate(date) || date < start || !Number.isSafeInteger(cents)) return;
   const item = periods[monthDistance(first, date)];
   if (item) item[field] = checkCents(item[field] + cents, 'Monatssumme');
  }
  function recurring(anchor, interval, onDate) {
   if (!isoDate(anchor) || ![1, 3, 12].includes(interval)) return;
   const offset = Math.max(0, Math.floor(monthDistance(anchor, start) / interval) * interval);
   for (let i = offset; i < offset + months + interval; i += interval) onDate(addMonths(anchor, i));
  }
  const bookedIds = new Set(rows.map(r => r.id));
  for (const r of rows) {
   if (r.type === 'in' || r.type === 'out') record(r.date, 'booked', r.type === 'in' ? r.cents : -r.cents);
  }
  for (const r of rules) {
   if (!Number.isSafeInteger(r.cents) || r.cents <= 0 || !['in','out'].includes(r.type)) continue;
   recurring(r.start, r.interval, date => {
    if (!bookedIds.has(r.id + '-' + date)) record(date, 'recurring', r.type === 'in' ? r.cents : -r.cents);
   });
  }
  const openContractMonths = new Set(),ledger=FinanceHubLedger.index(docs,rows);
  const plannedLoans=credits.filter(isPlannedLoan);
  const knownLoans=new Set(plannedLoans.map(loan=>loan.id)),loanCoverage=new Map();
  for (const d of docs) {
   const i=d.invoice,pending=FinanceHubLedger.pendingPayments(d,ledger,start);
   if(d.contractId&&FinanceHubLedger.payableKind(d)&&['open','paid'].includes(i?.status)){
    const dates=i.installments?.length?i.installments.map(item=>item.date):[i.due];
    for(const date of dates)if(isoDate(date))openContractMonths.add(d.contractId+'/'+date.slice(0,7));
   }
   for(const item of pending)record(item.date,'invoices',item.cents);
   if(pending.length&&FinanceHubLedger.payableKind(d)){
    // An actual booking explicitly linked to both objects identifies the same obligation.
    const scheduleKeys=new Set((ledger.byDoc.get(d.id)||[]).filter(row=>
     row.type==='out'&&knownLoans.has(row.loanId)&&isoDate(row.loanDate)).map(row=>row.loanId+'/'+row.loanDate));
    if(scheduleKeys.size===1){
     const key=scheduleKeys.values().next().value;
     const outstanding=pending.reduce((sum,item)=>checkCents(sum-item.cents,'Belegsaldo'),0);
     loanCoverage.set(key,checkCents((loanCoverage.get(key)||0)+outstanding,'Planabdeckung'));
    }
   }
  }
  for(const loan of plannedLoans){
   for(const item of FinanceHubLedger.loanRemainders(loan,scheduleLoan(loan).rows,rows)){
    const remaining=Math.max(0,item.remaining-(loanCoverage.get(loan.id+'/'+item.date)||0));
    if(remaining&&item.date>=start)record(item.date,'loans',-remaining);
   }
  }
  const ruleIds = new Set(rules.map(r => r.id));
  for (const c of contracts) {
   if (c.inactive || !Number.isSafeInteger(c.cents) || c.cents < 0 || ruleIds.has(c.ruleId)) continue;
   const changes = contractAmounts(c);
   recurring(c.start, c.interval, date => {
    if ((c.end && date > c.end) || openContractMonths.has(c.id + '/' + date.slice(0, 7))) return;
    const change = changes.findLast(item => item.date <= date);
    record(date, 'contracts', -(change?.cents ?? c.cents));
   });
  }
  return periods.map(period => {
   const net = checkCents(period.recurring + period.contracts + period.invoices + period.loans + period.booked, 'Monatssaldo');
   balance = checkCents(balance + net, 'Prognosesaldo');
   return {...period, net, balance};
  });
 }

 function summarizeObject(rows, id, type, year) {
  const months = new Map();
  let incoming = 0, outgoing = 0;
  for (const row of rows) {
   if (row[type] !== id || !isoDate(row.date) || !row.date.startsWith(year + '-') ||
       !Number.isSafeInteger(row.cents) || row.cents <= 0 || !['in','out'].includes(row.type)) continue;
   const month = row.date.slice(0, 7);
   const entry = months.get(month) || {in: 0, out: 0};
   entry[row.type] = checkCents(entry[row.type] + row.cents, 'Objektkosten');
   months.set(month, entry);
   if (row.type === 'in') incoming = checkCents(incoming + row.cents, 'Objekteinnahmen');
   else outgoing = checkCents(outgoing + row.cents, 'Objektausgaben');
  }
  return {incoming, outgoing, net: incoming - outgoing, months: [...months].sort(([a],[b]) => a.localeCompare(b))};
 }
 return Object.freeze({isoDate, addMonths, annuityPayment, scheduleLoan, isPlannedLoan, forecast, summarizeObject});
})();
