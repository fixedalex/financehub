const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../core.js');
require('../portfolio.js');
const {position,quantity,summarize,history}=FinanceHubPortfolio;
const asset={id:'etf',name:'Synthetischer ETF',assetClass:'ETFs',annualDividend:30,events:[],quotes:[]};
const buy=(units,cents,date='2028-01-01')=>({type:'buy',units,cents,date});
const sell=(units,cents,date='2028-02-01')=>({type:'sell',units,cents,date});
const dividend=(cents,date='2028-03-01')=>({type:'dividend',cents,date});
const quote=(cents,date='2028-01-31')=>({cents,date});
const at=(events,quotes=[],asOf='2028-12-31',patch={})=>position({...asset,...patch,events,quotes},asOf);

for(const [name,value,wanted] of [
 ['ganze Stücke','8',8000000],['Dezimalkomma','0,75',750000],['Dezimalpunkt','1.25',1250000],
 ['kleinste Stückgröße','0,000001',1],['maximale Stückgröße','999999999.999999',999999999999999],
])test('Stückzahl '+name,()=>assert.equal(quantity(value),wanted));
for(const [name,value] of [
 ['null','0'],['negativ','-1'],['mehr als sechs Dezimalstellen','0.0000001'],['Gruppierung','12.345,67'],
 ['wissenschaftliche Notation','1e-2'],['sichtbarer Zusatz','2 Stück'],['zu großer ganzzahliger Anteil','1000000000'],
])test('Stückzahl verweigert '+name,()=>assert.throws(()=>quantity(value),RangeError));

for(const [name,events,quotes,wanted] of [
 ['Kauf ohne Marktpreis',[buy(2000000,1500)],[],[2000000,1500,null,0,null,0,60]],
 ['Teilverkauf mit Gewinn',[buy(2000000,1500),sell(1000000,1100)],[quote(900)],[1000000,750,900,350,150,0,30]],
 ['Verkauf mit realisiertem Verlust',[buy(3000000,3000),sell(1000000,800)],[quote(1200)],[2000000,2000,2400,-200,400,0,60]],
 ['vollständig aufgelöst',[buy(2000000,1500),sell(2000000,1000),dividend(50)],[],[0,0,0,-500,0,50,0]],
 ['FIFO über zwei Käufe',[buy(1000000,1000),buy(2000000,4000,'2028-01-15'),sell(1500000,4000)],[quote(2500)],[1500000,3000,3750,2000,750,0,45]],
 ['historischer Kurs von null',[buy(1000000,1500)],[quote(0)],[1000000,1500,0,0,-1500,0,30]],
 ['Bruchstücke runden Kurs und Dividende unabhängig',[buy(500000,80)],[quote(101)],[500000,80,51,0,-29,0,15]],
 ['Halber Cent in Dividendenprognose',[buy(50000,80)],[quote(25)],[50000,80,1,0,-79,0,2]],
 ['Dividenden nach Verkauf bleiben Ist-Ertrag',[buy(1000000,1500),sell(1000000,1700),dividend(120),dividend(30,'2028-04-04')],[],[0,0,0,200,0,150,0]],
])test('Depot bewertet '+name,()=>{
 const x=at(events,quotes);
 assert.deepEqual([x.units,x.basis,x.market,x.realized,x.unrealized,x.dividends,x.forwardDividend],wanted);
});

test('Teilverkaufsrundungen erhalten bei vollständigem Verkauf die gesamten Anschaffungskosten',()=>{
 const x=at([buy(3000000,100),sell(1000000,50),sell(1000000,50,'2028-03-01'),sell(1000000,50,'2028-04-01')]);
 assert.deepEqual([x.units,x.basis,x.realized],[0,0,50]);
});
test('Stichtag schließt spätere Verkäufe, Dividenden und Kurse aus',()=>{
 const x=at([buy(1000000,500),sell(1000000,950),dividend(10)],[quote(600),quote(800,'2028-02-01')],'2028-01-31');
 assert.deepEqual([x.units,x.market,x.realized,x.dividends],[1000000,600,0,0]);
});
test('Letzter Kurs nach Datum zählt unabhängig von Eingabereihenfolge',()=>{
 const quotes=[quote(1100,'2028-03-31'),quote(1200,'2028-02-28')];
 assert.equal(at([buy(1000000,1000)],quotes).market,1100);
 assert.equal(quotes[0].date,'2028-03-31');
});
test('Ereignisse werden chronologisch verarbeitet, Eingabereihenfolge wird nicht umsortiert',()=>{
 const events=[sell(1000000,1500),buy(1000000,1200)];
 assert.equal(at(events).realized,300);
 assert.equal(events[0].type,'sell');
});
test('Gleiche Tagesdaten verwenden die explizite Eingabereihenfolge',()=>{
 const x=at([buy(1000000,1200),sell(1000000,1500,'2028-01-01'),buy(1000000,1000)]);
 assert.deepEqual([x.realized,x.basis],[300,1000]);
});
for(const [name,assetPatch] of [
 ['fehlende Klassifizierung',{assetClass:'???'}],
 ['negative Jahresdividende',{annualDividend:-100}],['nicht numerische Jahresdividende',{annualDividend:NaN}],
 ['mehrfacher Verkauf desselben Bestands',{events:[buy(1000000,500),sell(1000000,600),sell(1,1,'2028-03-01')]}],
 ['Verkauf vor Kauf',{events:[buy(1000000,500),sell(1000000,600,'2027-12-31')]}],
 ['Nullwert für eine Bewegung',{events:[buy(1000000,0)]}],
 ['unmögliche Schaltjahresbuchung',{events:[dividend(13,'2027-02-29')]}],
 ['fremde Zahlungsart',{events:[{...dividend(100),type:'interest'}]}],
 ['nicht ganzzahlige Micro-Stückzahl',{events:[buy(.5,100)]}],
 ['ungültige Kursbewertung',{quotes:[quote(-1)]}],
 ['widersprüchliche Bewertungen am selben Stichtag',{quotes:[quote(1),quote(2)]}],
 ['überlaufender Depotwert',{events:[buy(2000000,100)],quotes:[quote(Number.MAX_SAFE_INTEGER)]}],
])test('Depot verweigert '+name,()=>assert.throws(()=>position({...asset,...assetPatch},'2028-12-31'),RangeError));

const stocks={...asset,id:'stock',assetClass:'Aktien',events:[buy(1000000,40),dividend(23)],quotes:[quote(60)]};
const etf={...asset,events:[buy(1000000,25),dividend(30)],quotes:[quote(40)]};
test('Anlageklassen bilden Anteil auf Basis bekannter Werte und melden fehlende Kurse',()=>{
 const other={...asset,id:'unclear',assetClass:'Anleihen',events:[buy(1000000,100)]};
 const s=summarize([stocks,etf,other],'2028-03-31');
 assert.deepEqual(s.totals,{market:100,realized:0,dividends:53,unrealized:35,forwardDividend:90,unpriced:1});
 assert.deepEqual(s.allocation,[{assetClass:'Aktien',market:60,share:.6},{assetClass:'ETFs',market:40,share:.4}]);
});
test('Anlageklassen fassen unterschiedliche Wertpapiere zusammen',()=>{
 const s=summarize([stocks,{...etf,assetClass:'Aktien'}],'2028-03-31');
 assert.deepEqual(s.allocation,[{assetClass:'Aktien',market:100,share:1}]);
});
test('Anlageklasse mit ausschließlich Nullwerten erzeugt weder NaN noch einen Anteil',()=>{
 const s=summarize([{...stocks,quotes:[quote(0)]}],'2028-03-31');
 assert.deepEqual(s.allocation,[{assetClass:'Aktien',market:0,share:0}]);
});
test('Historische Depotentwicklung verwendet Monatsenden einschließlich Schalttag und aktuellen Stichtag',()=>{
 const s=history([stocks],'2028-03-15',3);
 assert.deepEqual(s,[{date:'2028-01-31',market:60,unpriced:0,realized:0,dividends:0},
  {date:'2028-02-29',market:60,unpriced:0,realized:0,dividends:0},
  {date:'2028-03-15',market:60,unpriced:0,realized:0,dividends:23}]);
});
test('Marktwert vor Kauf und ungepreister Bestand bleiben in der Historie unterscheidbar',()=>{
 const other={...asset,events:[buy(1000000,50,'2028-02-19')],quotes:[quote(90,'2028-03-08')]};
 assert.deepEqual(history([other],'2028-03-15',3).map(x=>[x.market,x.unpriced]),[[0,0],[0,1],[90,0]]);
});
test('Historie grenzt den aktuellen Monat am gewählten Datum ab',()=>{
 const later={...asset,events:[buy(1000000,100),sell(1000000,110,'2028-02-20')],quotes:[quote(150)]};
 assert.deepEqual(history([later],'2028-02-15',1).map(x=>[x.market,x.realized]),[[150,0]]);
});
for(const [name,date,months] of [
 ['unmögliches Datum','2026-02-29',12],['leer gewünschter Zeitraum','2028-01-01',0],
 ['mehr als fünf Jahre','2028-01-01',61],
])test('Depotgeschichte verweigert '+name,()=>assert.throws(()=>history([],date,months),RangeError));
