'use strict';

function planMoney(id) {
 const text = $(id).value;
 const value = Number(text);
 if (!text || !Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100))) {
  throw Error('Bitte gültigen Eurobetrag angeben.');
 }
 return Math.round(value * 100);
}

function fillSelect(id, items, selected, title) {
 const select = $(id);
 select.replaceChildren(new Option(title,''),
  ...items.map(item => new Option(item.name,item.id)));
 select.value = items.some(item => item.id === selected) ? selected : '';
}

function renderPlanning() {
 const now=today(),year = $('objectYear').value || now.slice(0,4);
 const initial = data.reduce((sum,row) => row.date < now ?
  sum + (row.type === 'in' ? row.cents : -row.cents) : sum, 0);
 try {
  const opening = $('planOpening').value ? planMoney('planOpening') : initial;
  const result = FinanceHubCore.forecast({start:now, months:Number($('planMonths').value),
   opening, rules, contracts, docs, rows:data, credits});
  $('planResult').textContent = 'Start ' + eur(opening) + ' · Prognosesaldo ' + eur(result.at(-1).balance);
  $('planRows').replaceChildren(...result.map(row => {
   const tr=document.createElement('tr');
   for(const value of [row.month,row.booked,row.recurring,row.contracts,row.invoices,row.loans,row.balance]){
    const cell=document.createElement('td');cell.textContent=typeof value==='number'?eur(value):value;tr.append(cell);
   }
   return tr;
  }));
 } catch (error) {
  $('planRows').replaceChildren();
  $('planResult').textContent=error.message;
 }
 const list = $('propertyList');
 list.replaceChildren();
 for(const property of properties){
  const summary=FinanceHubLedger.propertyMetrics(data,property,year);
  const loans=credits.filter(c=>c.property===property.id&&FinanceHubCore.isPlannedLoan(c));
  const valuations=[...(property.valuations||[])].sort((a,b)=>a.date.localeCompare(b.date));
  const container=document.createElement('section'),title=document.createElement('h3');
  title.textContent=property.name;container.append(title);
  nodeLine(container,'Einnahmen '+eur(summary.incoming)+' · Ausgaben '+eur(summary.outgoing)+' · Cashflow '+eur(summary.net));
  nodeLine(container,'Miete '+eur(summary.rent)+' · Erstattungen '+eur(summary.refunds)+' · Schuldendienst '+eur(summary.debtService));
  nodeLine(container,'Cashflow vor Schuldendienst '+eur(summary.beforeDebt)+' · danach '+eur(summary.equityCash));
  if(summary.grossYield!==null){
   const percent=new Intl.NumberFormat('de-DE',{style:'percent',maximumFractionDigits:2});
   nodeLine(container,'Bruttomietrendite '+percent.format(summary.grossYield)+' · Cashflow-Rendite '+percent.format(summary.cashYield));
  }
  const labels={operating:'Betriebskosten',maintenance:'Instandhaltung',acquisition:'Anschaffung',debt:'Schuldendienst',other:'Sonstige Kosten'};
  for(const [type,cents] of Object.entries(summary.costs))nodeLine(container,labels[type]+' · '+eur(cents));
  for(const unit of property.units||[]){
   const result=FinanceHubCore.summarizeObject(data.filter(row=>row.property===property.id),unit.id,'unitId',year);
   nodeLine(container,unit.name+' · Einnahmen '+eur(result.incoming)+' · Ausgaben '+eur(result.outgoing));
  }
  for(const value of valuations)nodeLine(container,'Bewertung '+deDate(value.date)+' · '+eur(value.cents));
  for(const loan of loans){
   const schedule=FinanceHubCore.scheduleLoan(loan);
   const balance=schedule.rows.filter(r=>r.date<=now).at(-1)?.balance ?? loan.principal;
   nodeLine(container,loan.name+' · Rechnerische Restschuld '+eur(balance));
  }
  const button=document.createElement('button');button.textContent='Immobilie bearbeiten';
  button.onclick=()=>{
   $('propertyForm').dataset.edit=property.id;
   $('propertyName').value=property.name;
   $('propertyCost').value=property.cost/100;
   $('propertyUnits').value=(property.units||[]).map(u=>u.name).join('\n');
   $('propertyName').focus();
  };
  container.append(button);list.append(container);
 }
 fillSelect('creditProperty',properties,$('creditProperty').value,'Keine Immobilie');
 fillSelect('contractProperty',properties,$('contractProperty').value,'Keine Immobilie');
 fillSelect('contractRuleId',rules.filter(r=>r.type==='out'),$('contractRuleId').value,'Keine Buchungsregel');
 fillSelect('contractVehicle',vehicles,$('contractVehicle').value,'Kein Fahrzeug');
 fillSelect('docContract',contracts,$('docContract').value,'Kein Vertrag');
 fillSelect('bookVehicle',vehicles,$('bookVehicle').value,'Kein Fahrzeug');
 const prior=$('creditView').value;
 fillSelect('creditView',credits,prior,'Kredit wählen');
 renderCredit();
}

function renderCredit() {
 const target=$('creditRows'),credit=credits.find(c=>c.id===$('creditView').value);
 target.replaceChildren();
 $('creditSummary').textContent='';
 if(!credit)return;
 const result=FinanceHubCore.scheduleLoan(credit);
 const asOf=today();
 const current=result.rows.filter(row=>row.date<=asOf).at(-1)?.balance ?? credit.principal;
 $('creditSummary').textContent=(credit.comparisonOnly?'Nur Vergleich · ':'')+'Rechnerische Restschuld heute '+eur(current)+
  ' · Zinsen im Plan '+eur(result.interestTotal)+' · Rest am Planende '+eur(result.balance);
 for(const row of result.rows){
  const tr=document.createElement('tr');
  for(const value of [deDate(row.date),eur(row.regular),eur(row.extra),eur(row.interest),eur(row.principalPaid),eur(row.balance)]){
   const cell=document.createElement('td');cell.textContent=value;tr.append(cell);
  }
  target.append(tr);
 }
}

function fillUnits(propertyId, selected=''){
 fillSelect('bookUnit',properties.find(p=>p.id===propertyId)?.units||[],selected,'Keine Wohneinheit');
}

function suggestContract(reference) {
 const key=normMatch(reference);
 if(key.length<5)return '';
 const candidates=contracts.filter(c=>normMatch(c.ref)===key);
 return candidates.length===1?candidates[0].id:'';
}

function fillLoanDates(value=''){
 const loan=credits.find(c=>c.id===$('bookLoan').value);
 const select=$('bookLoanDate');
 select.replaceChildren(new Option('Planrate wählen',''));
 if(!loan)return;
 const schedule=FinanceHubLedger.loanRemainders(loan,FinanceHubCore.scheduleLoan(loan).rows,data);
 for(const r of schedule.filter(r=>r.remaining>0||r.date===value)){
  select.add(new Option(deDate(r.date)+' · geplant '+eur(r.planned)+' · offen '+eur(r.remaining),r.date));
 }
 if(Array.from(select.options).some(option=>option.value===value))select.value=value;
 if(loan.property&&$('bookProperty').value!==loan.property){
  propertyOptions('bookProperty',loan.property);fillUnits(loan.property);
 }
}

function initPlanning() {
 $('objectYear').value=today().slice(0,4);
 for(const id of ['planMonths','planOpening'])$(id).onchange=renderPlanning;
 $('objectYear').onchange=()=>{renderPlanning();renderManaged()};
 $('creditView').onchange=renderCredit;
 $('creditCancel').onclick=()=>{
  delete $('creditForm').dataset.edit;
  $('creditForm').reset();
  $('creditCancel').hidden=true;
 };
 $('creditEdit').onclick=()=>{
  const existing=credits.find(c=>c.id===$('creditView').value);
  if(!existing)return;
  $('creditForm').dataset.edit=existing.id;
  const fields={Name:existing.name,Property:existing.property,Start:existing.start,Principal:existing.principal/100,
   Payment:existing.payment===undefined?'':existing.payment/100,Rate:existing.annualBps/100,
   Term:existing.term||'',FixedUntil:existing.fixedUntil||'',
   Extra:(existing.extras||[]).map(x=>x.month+';'+x.cents/100).join('\n'),
   Changes:(existing.rateChanges||[]).map(x=>[x.month,x.bps/100,x.term||'',x.payment?x.payment/100:''].join(';')).join('\n')};
  for(const [suffix,entry] of Object.entries(fields))$('credit'+suffix).value=entry??'';
  $('creditComparison').checked=Boolean(existing.comparisonOnly);
  $('creditCancel').hidden=false;
  $('creditName').focus();
 };
 $('bookProperty').onchange=()=>fillUnits($('bookProperty').value);
 $('bookLoan').onchange=()=>fillLoanDates();
 $('propertyCancel').onclick=()=>{delete $('propertyForm').dataset.edit;$('propertyForm').reset()};
 $('propertyForm').onsubmit=async event=>{
  event.preventDefault();
  const id=event.target.dataset.edit;
  try{
   const previous=properties.find(x=>x.id===id);
   const name=$('propertyName').value.trim();
   if(!name)throw Error('Bitte einen Namen angeben.');
   const names=[...new Set($('propertyUnits').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
   const units=names.map(name=>previous?.units?.find(u=>u.name===name)||{name,id:crypto.randomUUID()});
   if(previous?.units?.some(u=>!units.some(newUnit=>newUnit.id===u.id)&&(data.some(b=>b.unitId===u.id)||finance31.rentals.some(r=>r.leases.some(l=>l.unitId===u.id))))) {
    throw Error('Wohneinheiten mit Buchungen können hier nicht entfernt oder umbenannt werden.');
   }
   const date=$('propertyDate').value,valuation=$('propertyValue').value?planMoney('propertyValue'):null;
   if((!!date)!==(valuation!==null))throw Error('Für eine Bewertung werden Datum und Wert benötigt.');
   const valuations=[...(previous?.valuations||[])].filter(v=>v.date!==date);
   if(date)valuations.push({date,cents:valuation});
   const item={id:id||crypto.randomUUID(),name,cost:planMoney('propertyCost'),units,valuations};
   const next=id?properties.map(p=>p.id===id?item:p):[...properties,item];
   await persist({...state(),properties:next});properties=next;
   $('propertyCancel').click();extras();
  }catch(error){alert(error.message)}
 };
 $('creditForm').onsubmit=async event=>{
  event.preventDefault();
  try{
   const extrasText=$('creditExtra').value.trim();
   const additional=extrasText?extrasText.split(/\r?\n/).map(line=>{
    const match=line.trim().match(/^(\d+);\s*(\d+(?:[,.]\d{1,2})?)$/);
    if(!match)throw Error('Sondertilgungen bitte als Monat;Euro eingeben.');
    return {month:Number(match[1]),cents:Math.round(Number(match[2].replace(',','.'))*100)};
   }):[];
   const name=$('creditName').value.trim();
   if(!name)throw Error('Bitte einen Kreditnamen angeben.');
   const id=event.target.dataset.edit||crypto.randomUUID();
   const prior=credits.find(c=>c.id===id);
   const term=$('creditTerm').value?Number($('creditTerm').value):undefined;
   const rateChanges=$('creditChanges').value.trim().split(/\r?\n/).filter(Boolean).map(line=>{
    const values=line.split(';').map(x=>x.trim());
    if(values.length<2||values.length>4||!/^\d+$/.test(values[0]))throw Error('Zinswechsel bitte als Monat;Prozent;Restlaufzeit eingeben.');
    return {month:Number(values[0]),bps:FinanceHubLedger.parseEuros(values[1]),
     term:values[2]?Number(values[2]):undefined,payment:values[3]?FinanceHubLedger.parseEuros(values[3]):undefined};
   });
   const item={...prior,id,name,property:$('creditProperty').value,start:$('creditStart').value,
    principal:planMoney('creditPrincipal'),payment:$('creditPayment').value?planMoney('creditPayment'):undefined,
    annualBps:FinanceHubLedger.parseEuros($('creditRate').value),extras:additional,term,rateChanges,
    fixedUntil:$('creditFixedUntil').value,comparisonOnly:$('creditComparison').checked};
   if(term!==undefined)item.payment=FinanceHubCore.annuityPayment(item.principal,item.annualBps,term);
   const schedule=FinanceHubCore.scheduleLoan(item);
   if(prior){
    const matched=data.filter(row=>row.loanId===id);
    if(item.comparisonOnly&&matched.length)throw Error('Kreditpläne mit zugeordneten Buchungen können nicht zum Vergleichsplan werden.');
    const amounts=FinanceHubLedger.loanRemainders(item,schedule.rows,matched);
    if(matched.some(row=>!amounts.some(x=>x.date===row.loanDate)||item.property&&row.property!==item.property)||
       amounts.some(row=>row.booked>row.planned))throw Error('Der neue Plan widerspricht bereits zugeordneten Buchungen.');
   }
   const next=prior?credits.map(c=>c.id===id?item:c):[...credits,item];
   await persist({...state(),credits:next});credits=next;
   $('creditCancel').click();renderPlanning();$('creditView').value=item.id;renderCredit();
  }catch(error){alert(error.message)}
 };
}
