'use strict';

const dashboardItems=['summary','assets','openInvoices','contracts'];
const newFinance31=()=>({rentals:[],portfolio:[],scenarios:[],dashboard:[...dashboardItems]});
let finance31=newFinance31();

function validateFinance31(value){
 if(value===undefined)return;
 if(!value||!['rentals','portfolio','scenarios','dashboard'].every(key=>Array.isArray(value[key]))||
    value.dashboard.some(key=>!dashboardItems.includes(key))||
    new Set(value.dashboard).size!==value.dashboard.length)
  throw new RangeError('Ungültiger V3.1-Tresorbereich.');
 for(const [items,key] of [[value.rentals,'propertyId'],[value.portfolio,'id'],[value.scenarios,'id']]){
  if(new Set(items.map(item=>item?.[key])).size!==items.length)throw new RangeError('Doppelte V3.1-Einträge.');
 }
 value.rentals.forEach(FinanceHubProperty.validateRental);
 for(const asset of value.portfolio){
  if(typeof asset?.id!=='string'||!asset.id||typeof asset.name!=='string'||!asset.name.trim())
   throw new RangeError('Ungültige Anlageposition.');
 }
 FinanceHubPortfolio.summarize(value.portfolio,'9999-12-31');
 FinanceHubPortfolio.summarize(value.portfolio,today());
 for(const s of value.scenarios){
  if(typeof s?.id!=='string'||!s.id||typeof s.name!=='string'||!s.name.trim())
   throw new RangeError('Ungültiges Szenario.');
  FinanceHubScenarios.validate(s);
 }
}

const moneyText=id=>FinanceHubLedger.parseEuros($(id).value);
const percentText=id=>{
 const raw=$(id).value.trim(),negative=raw.startsWith('-');
 return (negative?-1:1)*FinanceHubLedger.parseEuros(negative?raw.slice(1):raw);
};
const signedMoneyText=id=>{
 const raw=$(id).value.trim(),negative=raw.startsWith('-');
 return (negative?-1:1)*FinanceHubLedger.parseEuros(negative?raw.slice(1):raw);
};
const lines31=id=>$(id).value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>line.split(';').map(x=>x.trim()));
const percentage31=value=>value===null?'–':new Intl.NumberFormat('de-DE',{style:'percent',maximumFractionDigits:2}).format(value);
const money31=value=>value===null?'kein Kurs':eur(value);

async function saveFinance31(key,value){
 const next={...finance31,[key]:value};
 await persist({...state(),finance31:next});
 finance31=next;
 renderDashboard31();
}
function rows31(target,values){
 $(target).replaceChildren(...values.map(row=>{
  const tr=document.createElement('tr');
  for(const item of row){const cell=document.createElement('td');cell.textContent=item;tr.append(cell)}
  return tr;
 }));
}
function list31(target,values){
 $(target).replaceChildren(...values.map(value=>{
  const item=document.createElement('li');item.textContent=value;return item;
 }));
}

function initV31(){
 $('planning31').innerHTML=`
 <section><h2>Planung und Anlagen</h2>
  <details name="planung31" open><summary>Immobilienplanung</summary>
   <form id="rent31Form">
    <label>Immobilie<select id="rent31Property" required></select></label>
    <div class="grid"><label>Eigenkapital in Euro<input id="rent31Equity" type="number" min="0" step="0.01" value="0" required></label>
    <label>Nicht umlegbare Kosten pro Monat<input id="rent31Operating" type="number" min="0" step="0.01" value="0" required></label>
    <label>Instandhaltungsrücklage pro Monat<input id="rent31Reserve" type="number" min="0" step="0.01" value="0" required></label>
    <label>Auswertungsjahr<input id="rent31Year" type="number" min="1900" max="9998" required></label></div>
    <label>Mietzeiträume als Einheit;Beginn;Ende;Kaltmiete;Nebenkostenvorauszahlung<textarea id="rent31Leases" rows="3" placeholder="Nord;2027-01-01;2028-01-01;800;150"></textarea></label>
    <small>Beginn und exklusives Ende jeweils am Monatsersten. Ein leeres Ende ist unbefristet. Zeiträume ohne Mietvertrag zählen als Leerstand. Nebenkostenvorauszahlungen werden separat ausgewiesen.</small>
    <p><button>Objektplan speichern</button></p>
   </form>
   <p id="rent31Result" role="status"></p><ul id="rent31Metrics"></ul>
   <div class="tableScroll"><table><thead><tr><th>Monat</th><th>Belegte Einheiten</th><th>Kaltmiete</th><th>Nebenkosten</th><th>Kreditdienst</th></tr></thead><tbody id="rent31Rows"></tbody></table></div>
   <details><summary>Verkauf vergleichen</summary><form id="sale31Form">
    <label>Verkaufsdatum<input id="sale31Date" type="date" required></label>
    <div class="grid"><label>Preis A in Euro<input id="sale31A" type="number" min="0" step="0.01" required></label>
     <label>Preis B in Euro<input id="sale31B" type="number" min="0" step="0.01" required></label>
     <label>Verkaufsgebühr in Prozent<input id="sale31Fee" type="number" min="0" max="100" step="0.01" value="0" required></label>
     <label>Zusätzliche Verkaufskosten<input id="sale31Other" type="number" min="0" step="0.01" value="0" required></label></div>
    <button>Preise vergleichen</button></form><ul id="sale31Result" aria-live="polite"></ul>
    <small>Vor Steuern. Zusätzliche Kosten können beispielsweise eine Vorfälligkeitsentschädigung enthalten.</small>
   </details>
  </details>
  <details name="planung31"><summary>Kreditvergleich</summary>
   <form id="loans31Form"><label>Kredit A<select id="loans31A" required></select></label>
    <label>Kredit B<select id="loans31B" required></select></label><button>Kredite vergleichen</button></form>
   <ul id="loans31Result" aria-live="polite"></ul>
   <small>Im Bereich Vermögen lassen sich Varianten als reine Vergleichspläne speichern. So erscheinen sie hier und bleiben aus der Zahlungsplanung heraus. Für denselben Ausgangsbetrag und dieselbe Laufzeit sind die Gesamtkosten direkt vergleichbar.</small>
  </details>
  <details name="planung31"><summary>Depot und Vermögensverlauf</summary>
   <form id="asset31Form"><label>Position<select id="asset31Pick"></select></label>
    <div class="grid"><label>Name<input id="asset31Name" maxlength="100" required></label>
     <label>Anlageklasse<select id="asset31Class"></select></label></div>
    <label>Erwartete Dividende pro Stück und Jahr in Euro<input id="asset31Yield" type="number" min="0" step="0.01" value="0" required></label>
    <label>Bewegungen als Datum;Kauf/Verkauf/Dividende;Stückzahl;Euro<textarea id="asset31Moves" rows="3" placeholder="2026-02-01;Kauf;10;1010"></textarea></label>
    <small>Bei Kauf und Verkauf den gesamten Nettozahlbetrag inklusive Gebühren eingeben. Dividenden haben keine Stückzahl.</small>
    <label>Kurse als Datum;Euro pro Stück<textarea id="asset31Quotes" rows="2" placeholder="2026-12-01;105"></textarea></label>
    <button>Position speichern</button> <button type="button" id="asset31Delete" hidden>Position löschen</button>
   </form>
   <p id="asset31Status" role="status"></p>
   <ul id="asset31Allocation"></ul>
   <div class="tableScroll"><table><thead><tr><th>Position</th><th>Stück</th><th>Einstand</th><th>Kurswert</th><th>Realisiert</th><th>Unrealisiert</th><th>Dividenden</th></tr></thead><tbody id="asset31Rows"></tbody></table></div>
   <p><button type="button" id="asset31History">24 Monatsstände berechnen</button></p>
   <div class="tableScroll"><table><thead><tr><th>Stichtag</th><th>Bewerteter Bestand</th><th>Ohne Kurs</th><th>Realisiert kumuliert</th><th>Dividenden kumuliert</th></tr></thead><tbody id="asset31HistoryRows"></tbody></table></div>
  </details>
  <details name="planung31"><summary>Langfristige Szenarien und Sparziele</summary>
   <form id="scenario31Form">
    <label>Szenario<select id="scenario31Pick"></select></label>
    <div class="grid"><label>Name<input id="scenario31Name" required maxlength="100"></label>
     <label>Startmonat<input id="scenario31Start" type="month" required></label>
     <label>Horizont<select id="scenario31Years"></select></label>
     <label>Liquidität zu Beginn<input id="scenario31Liquid" type="number" step="0.01" value="0" required></label>
     <label>Anlagenwert zu Beginn<input id="scenario31Invested" type="number" min="0" step="0.01" value="0" required></label>
     <label>Zusätzliche Einnahmen pro Monat<input id="scenario31Income" type="number" min="0" step="0.01" value="0" required></label>
     <label>Zusätzliche Ausgaben pro Monat<input id="scenario31Expenses" type="number" min="0" step="0.01" value="0" required></label>
     <label>Monatliche Einzahlung in Anlagen<input id="scenario31Investment" type="number" min="0" step="0.01" value="0" required></label>
     <label>Inflation pro Jahr (%)<input id="scenario31Inflation" type="number" min="-99" max="100" step="0.01" value="0" required></label>
     <label>Zusätzliches Einkommenswachstum pro Jahr (%)<input id="scenario31Growth" type="number" min="-99" max="100" step="0.01" value="0" required></label>
     <label>Anlagenrendite pro Jahr (%)<input id="scenario31Return" type="number" min="-99" max="100" step="0.01" value="0" required></label></div>
    <label><input id="scenario31Baseline" type="checkbox" style="width:auto"> Bestehende Buchungen, Fixkosten, offene Belege und Kredite einrechnen</label>
    <label>Anschaffungen als Datum;Name;Euro<textarea id="scenario31Purchases" rows="2"></textarea></label>
    <label>Sparziele als Datum;Name;Euro<textarea id="scenario31Goals" rows="2"></textarea></label>
    <button>Szenario speichern und berechnen</button> <button type="button" id="scenario31Delete" hidden>Löschen</button>
   </form>
   <p id="scenario31Result" role="status"></p>
   <ul id="scenario31GoalsResult"></ul>
   <label>Mit gespeichertem Szenario vergleichen<select id="scenario31Compare"></select></label>
   <p id="scenario31Diff"></p>
   <div class="tableScroll"><table><thead><tr><th>Monat</th><th>Basis</th><th>Einnahmen</th><th>Ausgaben</th><th>Anschaffungen</th><th>Anlagenrate</th><th>Liquidität</th><th>Verfügbar</th><th>Realwert</th><th>Anlagenwert</th></tr></thead><tbody id="scenario31Rows"></tbody></table></div>
   <small>Dies sind Annahmen ohne Steuern. Inflation und zusätzliches Einkommen ändern sich jährlich. Die Anlagenrendite wird auf das Startvermögen jedes Monats angewandt. Sparziele reservieren Liquidität und erzeugen keine Buchungen. Bestehende und zusätzliche Beträge getrennt erfassen.</small>
  </details>
 </section>`;
 $('asset31Class').replaceChildren(...FinanceHubPortfolio.classes.map(name=>new Option(name,name)));
 $('scenario31Years').replaceChildren(...FinanceHubScenarios.horizons.map(y=>new Option(y+' Jahre',y)));
 bindRent31();bindPortfolio31();bindScenario31();bindDashboard31();
 $('loans31Form').onsubmit=event=>{
  event.preventDefault();
  list31('loans31Result',['loans31A','loans31B'].map(id=>{
   const credit=credits.find(c=>c.id===$(id).value);
   const p=FinanceHubCore.scheduleLoan(credit);
   const cost=p.rows.reduce((sum,row)=>sum+row.regular+row.extra,0);
   return credit.name+' · Raten '+p.rows.length+' · Zahlungen '+eur(cost)+' · Zinsen '+eur(p.interestTotal)+' · Restschuld '+eur(p.balance);
  }));
 };
 resetV31Forms();
}

function resetV31Forms(){
 if(!$('rent31Form'))return;
 for(const id of ['rent31Form','sale31Form','loans31Form','asset31Form','scenario31Form'])$(id).reset();
 $('rent31Year').value=today().slice(0,4);
 $('sale31Date').value=today();
 $('scenario31Start').value=today().slice(0,7);
 for(const id of ['rent31Rows','rent31Metrics','sale31Result','loans31Result','asset31HistoryRows','scenario31Rows','scenario31GoalsResult'])$(id).replaceChildren();
 for(const id of ['rent31Result','asset31Status','scenario31Result','scenario31Diff'])$(id).textContent='';
 $('asset31Delete').hidden=$('scenario31Delete').hidden=true;
}

function refreshV31(){
 const old=id=>$(id).value;
 for(const id of ['rent31Property'])fillSelect(id,properties,old(id),'Immobilie wählen');
 for(const id of ['loans31A','loans31B'])fillSelect(id,credits.filter(c=>!c.inactive),old(id),'Kredit wählen');
 fillSelect('asset31Pick',finance31.portfolio,old('asset31Pick'),'Neue Position');
 fillSelect('scenario31Pick',finance31.scenarios,old('scenario31Pick'),'Neues Szenario');
 fillSelect('scenario31Compare',finance31.scenarios,old('scenario31Compare'),'Kein Vergleich');
 renderPortfolio31();
}

function bindRent31(){
 function selected(){return properties.find(p=>p.id===$('rent31Property').value)}
 function profile(){return finance31.rentals.find(p=>p.propertyId===selected()?.id)}
 function render(){
  const p=selected(),saved=profile();
  if(!saved||!p){
   $('rent31Result').textContent=p?'Objektplan eingeben und speichern.':'Immobilien im Bereich Vermögen anlegen.';
   rows31('rent31Rows',[]);list31('rent31Metrics',[]);
   return;
  }
  try{
   const result=FinanceHubProperty.rentalYear(p,saved,$('rent31Year').value,credits,data);
   $('rent31Result').textContent='Planjahr '+$('rent31Year').value+' · Leerstand '+percentage31(result.vacancy);
   list31('rent31Metrics',[
    'Kaltmiete '+eur(result.rent)+' · Nebenkostenvorauszahlungen '+eur(result.utilities),
    'Nicht umlegbare Kosten '+eur(result.operating)+' · Rücklage '+eur(result.reserve)+' · Kreditdienst '+eur(result.debt),
    'Plan-Cashflow '+eur(result.cash)+' · Tatsächlicher Buchungssaldo '+eur(result.history.net),
    'Bruttomietrendite '+percentage31(result.grossYield)+' · Nettomietrendite '+percentage31(result.netYield)+' · Eigenkapitalrendite '+percentage31(result.equityYield),
   ]);
   rows31('rent31Rows',result.months.map(r=>[r.date.slice(0,7),r.occupied,eur(r.rent),eur(r.utilities),eur(r.debt)]));
  }catch(error){$('rent31Result').textContent=error.message;rows31('rent31Rows',[]);list31('rent31Metrics',[])}
 }
 $('rent31Property').onchange=()=>{
  const saved=profile(),property=selected();
  for(const [id,key] of [['rent31Equity','equity'],['rent31Operating','operating'],['rent31Reserve','reserve']])
   $(id).value=(saved?.[key]||0)/100;
  $('rent31Leases').value=(saved?.leases||[]).map(r=>[property.units.find(u=>u.id===r.unitId)?.name||r.unitId,
   r.from,r.until,r.rent/100,r.utilities/100].join(';')).join('\n');
  list31('sale31Result',[]);render();
 };
 $('rent31Year').onchange=render;
 $('rent31Form').onsubmit=async event=>{
  event.preventDefault();
  const property=selected();
  if(!property)return;
  try{
   const leases=lines31('rent31Leases').map(line=>{
    const unit=property.units?.find(u=>u.name===line[0]);
    if(line.length!==5||!unit)throw Error('Mietzeile benötigt eine vorhandene Wohneinheit und fünf Felder.');
    return {unitId:unit.id,from:line[1],until:line[2],rent:FinanceHubLedger.parseEuros(line[3]),utilities:FinanceHubLedger.parseEuros(line[4])};
   });
   const next={propertyId:property.id,equity:moneyText('rent31Equity'),operating:moneyText('rent31Operating'),
    reserve:moneyText('rent31Reserve'),leases};
   FinanceHubProperty.validateRental(next);
   await saveFinance31('rentals',[...finance31.rentals.filter(p=>p.propertyId!==next.propertyId),next]);
   render();
  }catch(error){$('rent31Result').textContent=error.message}
 };
 $('sale31Form').onsubmit=event=>{
  event.preventDefault();
  const property=selected(),saved=profile();
  try{
   if(!property||!saved)throw Error('Zuerst einen Objektplan speichern.');
   const input={date:$('sale31Date').value,feeBps:percentText('sale31Fee'),other:moneyText('sale31Other')};
   list31('sale31Result',['A','B'].map(option=>{
    const outcome=FinanceHubProperty.sale(property,saved,credits,{...input,price:moneyText('sale31'+option)});
    return 'Szenario '+option+' · Restschuld '+eur(outcome.debt)+' · Nettoerlös '+eur(outcome.proceeds)+
     ' · Differenz zum Eigenkapital '+eur(outcome.gain)+' · Kapitalrendite '+percentage31(outcome.equityReturn);
   }));
  }catch(error){list31('sale31Result',[error.message])}
 };
}

const eventLabels={buy:'Kauf',sell:'Verkauf',dividend:'Dividende'};
function renderPortfolio31(){
 const r=FinanceHubPortfolio.summarize(finance31.portfolio,today());
 $('asset31Status').textContent='Bewerteter Bestand '+eur(r.totals.market)+' · Positionen ohne Kurs '+r.totals.unpriced+
  ' · Erwartete jährliche Dividende '+eur(r.totals.forwardDividend);
 rows31('asset31Rows',r.positions.map(p=>[p.name,(p.units/1e6).toLocaleString('de-DE'),eur(p.basis),money31(p.market),
  eur(p.realized),money31(p.unrealized),eur(p.dividends)]));
 list31('asset31Allocation',r.allocation.map(p=>p.assetClass+' '+eur(p.market)+' · '+percentage31(p.share)));
}
function bindPortfolio31(){
 $('asset31Pick').onchange=()=>{
  const asset=finance31.portfolio.find(x=>x.id===$('asset31Pick').value);
  $('asset31Name').value=asset?.name||'';
  $('asset31Class').value=asset?.assetClass||FinanceHubPortfolio.classes[0];
  $('asset31Yield').value=(asset?.annualDividend||0)/100;
  $('asset31Moves').value=(asset?.events||[]).map(r=>[r.date,eventLabels[r.type],r.units?r.units/1e6:'',r.cents/100].join(';')).join('\n');
  $('asset31Quotes').value=(asset?.quotes||[]).map(r=>[r.date,r.cents/100].join(';')).join('\n');
  $('asset31Delete').hidden=!asset;
 };
 $('asset31Form').onsubmit=async event=>{
  event.preventDefault();
  try{
   const item={id:$('asset31Pick').value||crypto.randomUUID(),name:$('asset31Name').value.trim(),
    assetClass:$('asset31Class').value,annualDividend:moneyText('asset31Yield'),
    events:lines31('asset31Moves').map(line=>{
     const type=Object.keys(eventLabels).find(key=>eventLabels[key].toLowerCase()===line[1]?.toLowerCase());
     if(line.length!==4||!type||type==='dividend'&&line[2])throw Error('Bewegungszeile prüfen.');
     return {date:line[0],type,units:type==='dividend'?0:FinanceHubPortfolio.quantity(line[2]),cents:FinanceHubLedger.parseEuros(line[3])};
    }),
    quotes:lines31('asset31Quotes').map(line=>{
     if(line.length!==2)throw Error('Kurszeile benötigt Datum und Stückkurs.');
     return {date:line[0],cents:FinanceHubLedger.parseEuros(line[1])};
    })};
   await saveFinance31('portfolio',[...finance31.portfolio.filter(a=>a.id!==item.id),item]);
   refreshV31();$('asset31Pick').value=item.id;$('asset31Pick').onchange();
   rows31('asset31HistoryRows',[]);
  }catch(error){$('asset31Status').textContent=error.message}
 };
 $('asset31Delete').onclick=async()=>{
  const id=$('asset31Pick').value;
  if(!id||!confirm('Position mit ihren Bewegungen und Kursen löschen?'))return;
  try{
   await saveFinance31('portfolio',finance31.portfolio.filter(a=>a.id!==id));
   refreshV31();$('asset31Pick').onchange();rows31('asset31HistoryRows',[]);
  }catch(error){$('asset31Status').textContent=error.message}
 };
 $('asset31History').onclick=()=>{
  try{
   rows31('asset31HistoryRows',FinanceHubPortfolio.history(finance31.portfolio,today()).map(r=>
    [deDate(r.date),eur(r.market),r.unpriced,eur(r.realized),eur(r.dividends)]));
  }catch(error){$('asset31Status').textContent=error.message}
 };
}

const scenarioInputs={Liquid:'liquid',Invested:'invested',Income:'income',Expenses:'expenses',
 Investment:'investment',Inflation:'inflation',Growth:'incomeBps',Return:'returnBps'};
function bindScenario31(){
 const project=s=>FinanceHubScenarios.project(s,{rules,contracts,docs,rows:data,credits});
 function render(s){
  const r=project(s);
  $('scenario31Result').textContent='Liquidität am Ende '+eur(r.last.liquid)+' · Anlagen '+eur(r.last.invested)+
   ' · Erstes Defizit '+(r.firstGap||'–')+' · Tiefster frei verfügbarer Stand '+eur(r.minimum);
  list31('scenario31GoalsResult',r.goals.map(g=>g.name+' · '+deDate(g.date)+' · '+(g.met?'reserviert':'nicht erreicht')+' · Ziel '+eur(g.cents)));
  rows31('scenario31Rows',r.months.map(m=>[m.month,eur(m.existing),eur(m.income),eur(m.expenses),eur(m.purchase),
   eur(m.investment),eur(m.liquid),eur(m.free),eur(m.realLiquid),eur(m.invested)]));
  const other=finance31.scenarios.find(x=>x.id===$('scenario31Compare').value);
  $('scenario31Diff').textContent='';
  if(other){
   const b=project(other);
   $('scenario31Diff').textContent=other.start!==s.start||other.years!==s.years?
    'Unterschiedliche Startzeiten oder Horizonte. Für einen direkten Vergleich dieselben Daten verwenden.':
    'Differenz gegenüber '+other.name+' · Liquidität '+eur(r.last.liquid-b.last.liquid)+' · Anlagen '+eur(r.last.invested-b.last.invested);
  }
 }
 $('scenario31Pick').onchange=()=>{
  const s=finance31.scenarios.find(x=>x.id===$('scenario31Pick').value);
  $('scenario31Name').value=s?.name||'';
  $('scenario31Start').value=s?.start.slice(0,7)||today().slice(0,7);
  $('scenario31Years').value=s?.years||1;
  $('scenario31Baseline').checked=!!s?.includeBaseline;
  $('scenario31Delete').hidden=!s;
  for(const [suffix,field] of Object.entries(scenarioInputs))$('scenario31'+suffix).value=(s?.[field]||0)/100;
  for(const [id,key] of [['scenario31Purchases','purchases'],['scenario31Goals','goals']])
   $(id).value=(s?.[key]||[]).map(item=>[item.date,item.name,item.cents/100].join(';')).join('\n');
  if(s){
   try{render(s)}catch(error){$('scenario31Result').textContent=error.message}
  }else{
   for(const id of ['scenario31Rows','scenario31GoalsResult'])$(id).replaceChildren();
   $('scenario31Result').textContent=$('scenario31Diff').textContent='';
  }
 };
 $('scenario31Compare').onchange=()=>{
  const s=finance31.scenarios.find(x=>x.id===$('scenario31Pick').value);
  try{if(s)render(s)}catch(error){$('scenario31Result').textContent=error.message}
 };
 $('scenario31Form').onsubmit=async event=>{
  event.preventDefault();
  try{
   function events(id){
    return lines31(id).map(line=>{
     if(line.length!==3)throw Error('Terminzeile als Datum;Name;Euro eingeben.');
     return {date:line[0],name:line[1],cents:FinanceHubLedger.parseEuros(line[2])};
    });
   }
   const s={id:$('scenario31Pick').value||crypto.randomUUID(),name:$('scenario31Name').value.trim(),
    start:$('scenario31Start').value+'-01',years:Number($('scenario31Years').value),includeBaseline:$('scenario31Baseline').checked,
    liquid:signedMoneyText('scenario31Liquid'),invested:moneyText('scenario31Invested'),income:moneyText('scenario31Income'),
    expenses:moneyText('scenario31Expenses'),investment:moneyText('scenario31Investment'),inflation:percentText('scenario31Inflation'),
    incomeBps:percentText('scenario31Growth'),returnBps:percentText('scenario31Return'),
    purchases:events('scenario31Purchases'),goals:events('scenario31Goals')};
   project(s);
   await saveFinance31('scenarios',[...finance31.scenarios.filter(x=>x.id!==s.id),s]);
   refreshV31();$('scenario31Pick').value=s.id;$('scenario31Pick').onchange();
  }catch(error){$('scenario31Result').textContent=error.message}
 };
 $('scenario31Delete').onclick=async()=>{
  const id=$('scenario31Pick').value;
  if(!id||!confirm('Gespeichertes Szenario löschen?'))return;
  try{
   await saveFinance31('scenarios',finance31.scenarios.filter(s=>s.id!==id));
   refreshV31();$('scenario31Pick').onchange();
  }catch(error){$('scenario31Result').textContent=error.message}
 };
}
function bindDashboard31(){
 $('dashboard31Form').onsubmit=async event=>{
  event.preventDefault();
  const values=dashboardItems.filter(key=>$('dashChoice'+key).checked);
  try{await saveFinance31('dashboard',values);$('dashboard31Status').textContent='Übersicht gespeichert.'}
  catch(error){$('dashboard31Status').textContent=error.message}
 };
}
function renderDashboard31(){
 for(const key of dashboardItems){
  const visible=finance31.dashboard.includes(key);
  $('dashCard'+key).hidden=!visible;
  $('dashChoice'+key).checked=visible;
 }
 if(finance31.dashboard.includes('assets')){
  const p=FinanceHubPortfolio.summarize(finance31.portfolio,today()).totals;
  $('dashboard31Assets').textContent='Bewertetes Depot '+eur(p.market)+' · Erwartete jährliche Dividende '+eur(p.forwardDividend)+
   (p.unpriced?' · Ohne Kurs '+p.unpriced:'');
 }else $('dashboard31Assets').textContent='';
}
