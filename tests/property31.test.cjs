const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../core.js');
require('../ledger.js');
require('../property.js');
const {validateRental,rentalYear,sale}=FinanceHubProperty;
const property={id:'p',cost:20000000,units:[{id:'a'},{id:'b'}],valuations:[]};
const annual={propertyId:'p',equity:5000000,operating:10000,reserve:5000,leases:[]};
const lease=(overrides={})=>({unitId:'a',from:'2028-01-01',until:'',rent:100000,utilities:20000,...overrides});
const year=(leases=[],profile={},object=property,loans=[],rows=[])=>rentalYear(object,{...annual,leases,...profile},2028,loans,rows);
const loan={id:'l',property:'p',principal:1200000,start:'2028-01-01',annualBps:0,term:12};
const closing={date:'2028-04-15',price:22000000,feeBps:250,other:100000};

for(const [name,leases,expected] of [
 ['Vollvermietung zweier Einheiten',[lease(),lease({unitId:'b'})],[2400000,480000,24,0]],
 ['ein Mietstart unterjährig',[lease({from:'2028-07-01'})],[600000,120000,6,.75]],
 ['ausschließlicher Auszugsmonat',[lease({until:'2028-07-01'})],[600000,120000,6,.75]],
 ['Verträge über beide Jahresgrenzen',[lease({from:'2020-06-01',until:'2030-07-01'})],[1200000,240000,12,.5]],
 ['lückenlose Änderung der Kaltmiete',[lease({until:'2028-07-01'}),lease({from:'2028-07-01',rent:120000})],[1320000,240000,12,.5]],
 ['nur Nebenkostenpauschale ändert sich',[lease({until:'2028-07-01'}),lease({from:'2028-07-01',utilities:30000})],[1200000,300000,12,.5]],
 ['Leerstand zwischen Mietverträgen',[lease({until:'2028-04-01'}),lease({from:'2028-10-01'})],[600000,120000,6,.75]],
 ['beendet am Jahresanfang',[lease({from:'2027-01-01',until:'2028-01-01'})],[0,0,0,1]],
 ['erst im kommenden Jahr',[lease({from:'2029-01-01'})],[0,0,0,1]],
 ['Mietfreiheit zählt als belegt',[lease({rent:0,utilities:0})],[0,0,12,.5]],
 ['unterschiedliche Mietmodelle',[lease(),lease({unitId:'b',rent:70000,utilities:11000,from:'2028-04-01'})],[1830000,339000,21,.125]],
])test('Mietentwicklung bei '+name,()=>{
 const result=year(leases);
 assert.deepEqual([result.rent,result.utilities,result.occupied,result.vacancy],expected);
 assert.equal(result.capacity,24);
 assert.equal(result.rent,result.months.reduce((sum,m)=>sum+m.rent,0));
});

for(const [name,profile] of [
 ['kein Profil',null],['fehlender Objektbezug',{...annual,propertyId:''}],['negatives Eigenkapital',{...annual,equity:-1}],
 ['Rücklage mit Teilcent',{...annual,reserve:1.2}],['unklare Betriebskosten',{...annual,operating:'100'}],
 ['keine Mietliste',{...annual,leases:null}],['falscher Monatstag',{...annual,leases:[lease({from:'2028-02-29'})]}],
 ['Mietbeginn in ungültigem Monat',{...annual,leases:[lease({from:'2028-13-01'})]}],
 ['leerer Einheitenschlüssel',{...annual,leases:[lease({unitId:''})]}],
 ['Mietende vor Beginn',{...annual,leases:[lease({until:'2027-12-01'})]}],
 ['Beginn und Ende gleich',{...annual,leases:[lease({until:'2028-01-01'})]}],
 ['negative Vorauszahlung',{...annual,leases:[lease({utilities:-1})]}],
 ['offene Laufzeit überschneidet Fortsetzung',{...annual,leases:[lease(),lease({from:'2028-10-01'})]}],
 ['unterjährig überlappende Verträge',{...annual,leases:[lease({from:'2028-09-01'}),lease({until:'2028-12-01'})]}],
])test('Objektprofil verweigert '+name,()=>assert.throws(()=>validateRental(profile),RangeError));

test('Mietverträge werden chronologisch geordnet und Eingabedaten bleiben unverändert',()=>{
 const source=[lease({from:'2028-07-01'}),lease({until:'2028-07-01'})];
 const order=validateRental({...annual,leases:source}).get('a');
 assert.deepEqual(order.map(x=>x.from),['2028-01-01','2028-07-01']);
 assert.equal(source[0].from,'2028-07-01');
});
test('Mietauswertung trennt umlagefähige Zahlungen, Planrücklage und Renditen',()=>{
 const x=year([lease()]);
 assert.deepEqual([x.incomeBeforeDebt,x.cash,x.grossYield,x.netYield,x.equityYield],
  [1020000,1020000,.06,.051,.204]);
});
test('Investitionsobjekt ohne Einheiten hat keine Leerstandsquote',()=>{
 const x=year([],{}, {...property,units:[]});
 assert.deepEqual([x.occupied,x.capacity,x.vacancy,x.cash],[0,0,null,-180000]);
});
test('Fehlende Kaufbasis und fehlendes Eigenkapital ergeben keine Rendite',()=>{
 const x=year([lease()],{equity:0},{...property,cost:0});
 assert.deepEqual([x.grossYield,x.netYield,x.equityYield],[null,null,null]);
});
test('Historische Ist-Zahlen bleiben von der Mietplanung getrennt',()=>{
 const rows=[
  {id:'m',property:'p',date:'2028-01-01',type:'in',cents:10000,propertyCostType:'rent'},
  {id:'w',property:'p',date:'2028-02-01',type:'out',cents:4000,propertyCostType:'maintenance'},
  {id:'l',property:'p',date:'2028-02-01',type:'out',cents:1500,loanId:'l'},
  {id:'f',property:'q',date:'2028-01-01',type:'in',cents:90000,propertyCostType:'rent'},
 ];
 const x=year([lease()],{},property,[loan],rows);
 assert.deepEqual([x.rent,x.debt,x.cash,x.history.rent,x.history.debtService,x.history.equityCash],
  [1200000,1200000,-180000,10000,1500,4500]);
});
test('Bewertung übernimmt nur letzten Stichtag bis Jahresende',()=>{
 const p={...property,valuations:[{date:'2029-01-01',cents:25000000},{date:'2028-12-31',cents:23000000},{date:'2027-06-01',cents:20500000}]};
 assert.equal(year([],{},p).history.valuation.cents,23000000);
});
test('Tilgung verwendet Monatsstichtag und lässt fremde und inaktive Kredite aus',()=>{
 const x=year([],{},property,[{...loan,start:'2028-11-30'}, {...loan,property:'q'}, {...loan,inactive:true}]);
 assert.equal(x.debt,200000);
 assert.deepEqual(x.months.slice(-3).map(m=>m.debt),[0,100000,100000]);
});
test('Sondertilgung bleibt genau einmal im Objektplan',()=>{
 const x=year([],{},property,[{...loan,extras:[{month:1,cents:350000}]}]);
 assert.equal(x.months[0].debt,450000);
 assert.equal(x.debt,1200000);
});
test('Fremdes Mietprofil wird abgewiesen',()=>assert.throws(()=>year([],{propertyId:'q'}),/anderen Immobilie/));
test('Nicht vorhandene Einheit wird abgewiesen',()=>assert.throws(()=>year([lease({unitId:'u'})]),/Wohneinheit/));
test('Unmögliches Auswertungsjahr wird abgewiesen',()=>assert.throws(()=>rentalYear(property,annual,10000),/Auswertungsjahr/));
test('Sicherer Cent-Bereich gilt auch für Jahresrücklagen',()=>assert.throws(()=>year([],{reserve:Number.MAX_SAFE_INTEGER}),/Cent/));

for(const [name,when,want] of [
 ['vor Kreditbeginn','2027-12-31',1200000],['am ersten Ratentag','2028-01-01',1100000],
 ['vor der Monatsrate','2028-03-31',900000],['nach der Monatsrate','2028-04-15',800000],
 ['nach letzter Rate','2028-12-01',0],
])test('Verkauf berücksichtigt Restschuld '+name,()=>{
 const x=sale(property,annual,[loan,{...loan,property:'q'},{...loan,inactive:true}],{...closing,date:when});
 assert.equal(x.debt,want);
 assert.equal(x.fee,550000);
 assert.equal(x.proceeds,21350000-want);
 assert.equal(x.gain,16350000-want);
});
test('Verkauf rundet Gebühren centgenau und berücksichtigt Zwischenzufluss',()=>{
 const x=sale(property,{...annual,equity:0},[],{...closing,feeBps:5000,price:101,other:70,interim:20});
 assert.deepEqual([x.fee,x.proceeds,x.gain,x.equityReturn],[51,-20,0,null]);
});
for(const [name,patch] of [
 ['unmöglicher Stichtag',{date:'2028-02-30'}],['negativer Erlös',{price:-1}],['undefinierte Verkaufskosten',{other:undefined}],
 ['unmöglicher Gebührenanteil',{feeBps:10001}],['Zwischenbetrag mit Teilcent',{interim:1.5}],
])test('Verkauf verweigert '+name,()=>assert.throws(()=>sale(property,annual,[],{...closing,...patch}),RangeError));

test('Vergleichskredit verändert weder die aktive Objektplanung noch die Verkaufsrestschuld',()=>{
 const option={...loan,id:'second',comparisonOnly:true,principal:9000000};
 assert.equal(year([],{},property,[loan,option]).debt,1200000);
 assert.equal(sale(property,annual,[loan,option],closing).debt,800000);
});
