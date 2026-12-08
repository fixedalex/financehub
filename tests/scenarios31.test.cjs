const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../core.js');
require('../ledger.js');
require('../scenarios.js');
const {project,validate}=FinanceHubScenarios;
const model={start:'2028-01-01',years:1,liquid:800000,invested:150000,income:350000,
 expenses:200000,investment:50000,inflation:0,incomeBps:0,returnBps:0,
 purchases:[],goals:[],includeBaseline:false};
const run=(patch={},context={})=>project({...model,...patch},context);
const car={name:'Fiktiver Kleinwagen',date:'2028-07-14',cents:1000000};
const goal={name:'Fiktiver Notgroschen',date:'2028-06-20',cents:800000};

for(const [years,last] of [[1,'2028-12'],[5,'2032-12'],[10,'2037-12'],[20,'2047-12'],[30,'2057-12']]){
 test('Finanzmodell '+years+' Jahre ordnet Beiträge und Jahresende korrekt zu',()=>{
  const x=run({years});
  assert.equal(x.months.length,12*years);
  assert.equal(x.last.month,last);
  assert.equal(x.last.liquid,800000+1200000*years);
  assert.equal(x.last.invested,150000+600000*years);
 });
}
test('Start im Dezember rollt Termine korrekt um',()=>{
 const x=run({start:'2028-12-01'});
 assert.deepEqual(x.months.slice(0,2).map(r=>r.month),['2028-12','2029-01']);
 assert.equal(x.last.month,'2029-11');
});
test('Inflation erhöht eigene Ausgaben und Beiträge jährlich, reale Werte werden deflationiert',()=>{
 const x=run({years:5,inflation:250,incomeBps:300});
 const r=x.months[12];
 assert.deepEqual([r.income,r.expenses,r.investment,r.liquid,r.realLiquid],[360500,205000,51250,2104250,2052927]);
 assert.deepEqual([x.months[24].income,x.months[24].expenses,x.months[24].investment],[371315,210125,52531]);
});
test('Deflation und sinkendes Einkommen bleiben getrennte Annahmen',()=>{
 const x=run({years:5,inflation:-500,incomeBps:-1000});
 const r=x.months[12];
 assert.deepEqual([r.income,r.expenses,r.investment],[315000,190000,47500]);
 assert.equal(r.realLiquid,Math.round(r.liquid/.95));
});
test('Zahlungen ans Depot sind interne Transfers und schaffen keinen neuen Gesamtwert',()=>{
 const x=run({income:0,expenses:0});
 assert.equal(x.last.liquid+x.last.invested,model.liquid+model.invested);
});
test('Erster Anlageertrag bezieht sich nur auf bestehenden Anlagebestand',()=>{
 const x=run({invested:0,returnBps:1200});
 assert.deepEqual(x.months.slice(0,2).map(r=>r.earned),[0,474]);
});
test('Positive jährliche Rendite wird geometrisch auf Monate abgebildet',()=>{
 const x=run({invested:100000000,investment:0,returnBps:1000});
 assert.ok(Math.abs(x.last.invested-110000000)<=6);
});
test('Negative jährliche Rendite sinkt ohne Abbuchung vom Liquiditätskonto',()=>{
 const x=run({invested:100000000,investment:0,returnBps:-2000});
 assert.ok(Math.abs(x.last.invested-80000000)<=6);
 assert.equal(x.last.liquid,2600000);
});
test('Kauf belastet genau den ausgewählten Monat',()=>{
 const x=run({purchases:[car]});
 assert.deepEqual(x.months.slice(5,8).map(r=>r.purchase),[0,1000000,0]);
 assert.equal(x.last.liquid,1000000);
});
test('Mehrere Käufe im selben Monat werden vollständig erfasst',()=>{
 const x=run({purchases:[car,{name:'Gerät',date:'2028-07-31',cents:1201}]});
 assert.equal(x.months[6].purchase,1001201);
});
test('Käufe an Start und Ende zählen im selben Horizont',()=>{
 const x=run({purchases:[{...car,date:'2028-01-01'},{...car,date:'2028-12-31'}]});
 assert.equal(x.months[0].purchase,1000000);
 assert.equal(x.last.purchase,1000000);
 });
test('Sparziel reduziert freie Mittel und bleibt im Gesamtguthaben sichtbar',()=>{
 const x=run({goals:[goal]});
 assert.equal(x.months[5].liquid,1400000);
 assert.equal(x.months[5].free,600000);
 assert.equal(x.last.free,1200000);
 assert.deepEqual(x.goals,[{...goal,met:true,available:1400000}]);
});
test('Sparziele im selben Monat verwenden die Reihenfolge der Termine',()=>{
 const later={...goal,name:'Später',date:'2028-06-25'};
 const x=run({goals:[later,goal]});
 assert.deepEqual(x.goals.map(g=>[g.name,g.met,g.available]),[[goal.name,true,1400000],[later.name,false,600000]]);
});
test('Nicht erreichtes Ziel bindet kein Geld',()=>{
 const x=run({goals:[{...goal,cents:1500000}]});
 assert.equal(x.goals[0].met,false);
 assert.equal(x.months[5].free,x.months[5].liquid);
});
test('Sparziele nutzen exakt verfügbaren Betrag einschließlich letztem Cent',()=>{
 const x=run({goals:[{...goal,cents:1400000}]});
 assert.equal(x.goals[0].met,true);
 assert.equal(x.months[5].free,0);
 assert.equal(x.firstGap,null);
});
test('Aus Zahlungsengpass nach Sonderkauf bleibt erstes Datum trotz Erholung stabil',()=>{
 const x=run({liquid:0,purchases:[{...car,date:'2028-06-15',cents:700000}]});
 assert.deepEqual([x.firstGap,x.minimum,x.last.free],['2028-06',-100000,500000]);
});
test('Negativer Startsaldo bleibt als Engpass sichtbar trotz sofortigem Zahlungseingang',()=>{
 const x=run({liquid:-1233});
 assert.deepEqual([x.firstGap,x.minimum,x.months[0].free],['2028-01',-1233,98767]);
});
test('Gebundene Sparbeträge können später einen frei verfügbaren Engpass auslösen',()=>{
 const x=run({goals:[goal],purchases:[{...car,cents:900000}]});
 assert.deepEqual([x.firstGap,x.minimum,x.months[6].liquid,x.months[6].free],['2028-07',-200000,600000,-200000]);
});
const loan={id:'loan',principal:120000,start:'2028-01-01',annualBps:0,term:12};
test('Szenario schließt reale Buchungen, Fixkosten, Vertragsrate und Kredit ein',()=>{
 const x=run({includeBaseline:true},{
  rows:[{id:'payment',date:'2028-01-01',type:'out',cents:2000,loanId:'loan',loanDate:'2028-01-01'}],
  credits:[loan],
  rules:[{id:'rule',type:'in',start:'2028-01-01',interval:1,cents:11100}],
  contracts:[{id:'other',start:'2028-01-01',interval:1,cents:1111}],
 });
 assert.equal(x.months[0].existing,-11);
 assert.equal(x.months[1].existing,-11);
 assert.equal(x.last.liquid,1999868);
});
test('Alternativszenario ignoriert vorhandene Finanzplanung bei deaktivierter Option',()=>{
 const x=run({}, {credits:[loan]});
 assert.equal(x.last.liquid,2000000);
 assert.equal(x.last.existing,0);
});
test('Offene Rechnung wird im Basisszenario einmal zum Termin erfasst',()=>{
 const x=run({includeBaseline:true},{docs:[{id:'invoice',invoice:{status:'open',meta:{kind:'Rechnung'},amount:9444,due:'2028-04-04'}}]});
 assert.equal(x.months[3].existing,-9444);
 assert.equal(x.last.liquid,1990556);
});
test('Auswahl zwischen zwei Annahmen verändert lediglich Kosten im geplanten Monat',()=>{
 const first=run({purchases:[{...car,cents:123456}]});
 const second=run({purchases:[{...car,cents:223456}]});
 assert.equal(first.months[5].liquid,second.months[5].liquid);
 assert.equal(first.last.liquid-second.last.liquid,100000);
});
for(const [name,patch] of [
 ['unzulässiges Prognosejahr',{years:2}],['Tag mitten im Startmonat',{start:'2028-02-02'}],['unmögliches Datum',{start:'2028-02-30'}],
 ['Zeitraum nach Jahr 9999',{start:'9999-12-01'}],['Vermögen mit Teilcent',{invested:100.5}],
 ['negative monatliche Investition',{investment:-1}],['unbegrenzter Anfangssaldo',{liquid:Infinity}],
 ['negative Ausgaben',{expenses:-1}],['Zinsverlust über zugelassener Grenze',{returnBps:-10000}],
 ['nicht numerische Inflation',{inflation:'100'}],['Ertragsrate über Grenze',{incomeBps:10001}],
 ['fehlende Zielentscheidungen',{goals:null}],['unklare Basisintegration',{includeBaseline:1}],
 ['Anschaffung vor Start',{purchases:[{...car,date:'2027-12-31'}]}],
 ['Anschaffung am ersten Tag nach Ende',{purchases:[{...car,date:'2029-01-01'}]}],
 ['Sparziel ohne Namen',{goals:[{...goal,name:' '}]}],
 ['Sparziel ohne Zielbetrag',{goals:[{...goal,cents:0}]}],
 ['Anschaffung mit negativem Betrag',{purchases:[{...car,cents:-1}]}],
])test('Szenario verweigert '+name,()=>assert.throws(()=>validate({...model,...patch}),RangeError));
test('Szenario stoppt bei Überschreiten des sicheren Cent-Bereichs',()=>{
 assert.throws(()=>run({liquid:Number.MAX_SAFE_INTEGER}),/Cent/);
});
