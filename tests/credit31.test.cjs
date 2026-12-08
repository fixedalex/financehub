const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../core.js');
require('../ledger.js');
const {annuityPayment,scheduleLoan,forecast}=FinanceHubCore;
const baseline={principal:10000000,start:'2027-01-31',annualBps:400,term:240};

for(const [name,principal,bps,months,want] of [
 ['zinslos, Cent-Rundung',10000,0,3,3333],
 ['zinslos, sehr kleiner Rest',1,0,600,1],
 ['Standardhypothek 100k/20J',10000000,400,240,60598],
 ['Konsumkredit 20k/5J',2000000,650,60,39132],
 ['kurzfristig, nur letzte Rate',100000,1200,1,101000],
 ['Höchstzins, einjährig',120000,10000,12,16199],
 ['niedriger variabler Basiszins',10000000,1,360,27820],
 ['langfristig, mittlerer Zinssatz',25000000,325,360,108802],
 ['Halber Cent bei zinsfreiem Kredit',5,0,2,3],
])test('Annuität '+name,()=>assert.equal(annuityPayment(principal,bps,months),want));

for(const [name,amount,rate,period] of [
 ['Schuld null',0,400,120],['negativer Kredit',-1,400,120],['nicht ganzer Cent',1.1,400,120],
 ['zu hoher Kredit',1e12+1,400,120],['negativer Zins',12000,-1,120],['Rate über Grenze',12000,10001,120],
 ['Zins mit Bruchteil',12000,12.5,120],['fehlender Zins',12000,undefined,120],
 ['keine Laufzeit',12000,400,0],['zu langer Zeitraum',12000,400,601],['Laufzeit nicht ganzzahlig',12000,400,7.5],
])test('Annuität verweigert '+name,()=>assert.throws(()=>annuityPayment(amount,rate,period),RangeError));

test('Annuität tilgt centgenau einschließlich abweichender Schlussrate',()=>{
 const r=scheduleLoan(baseline);
 assert.equal(r.rows.length,240);
 assert.equal(r.balance,0);
 assert.equal(r.rows[0].regular,60598);
 assert.equal(r.rows[0].interest,33333);
 assert.equal(r.rows.reduce((a,x)=>a+x.principalPaid,0),baseline.principal);
 assert.equal(r.rows.reduce((a,x)=>a+x.interest,0),r.interestTotal);
});
test('Zinswechsel übernimmt neuen Zinssatz und behält ursprünglich festgelegte Rate',()=>{
 const {rows}=scheduleLoan({...baseline,rateChanges:[{month:2,bps:600}]});
 assert.equal(rows[1].bps,600);
 assert.equal(rows[1].regular,60598);
 assert.equal(rows[1].interest,Math.round(rows[0].balance*.005));
});
test('Anschlussfinanzierung bestimmt Rate anhand tatsächlich verbleibender Schuld und neuer Laufzeit',()=>{
 const r=scheduleLoan({...baseline,rateChanges:[{month:61,bps:650,term:120}]});
 const previous=r.rows[59].balance;
 assert.equal(r.rows[60].regular,annuityPayment(previous,650,120));
 assert.equal(r.rows.length,180);
 assert.equal(r.balance,0);
});
test('Anschlussfinanzierung mit Festbetrag beendet ursprünglichen Schlussratentermin',()=>{
 const r=scheduleLoan({principal:10000,start:'2027-01-01',annualBps:0,term:10,
  rateChanges:[{month:3,bps:0,payment:250}]});
 assert.equal(r.rows[9].regular,250);
 assert.equal(r.rows.length,34);
});
test('Niedrigere Rate kann unter Zins liegen und Restschuld korrekt erhöhen',()=>{
 const r=scheduleLoan({principal:100000,annualBps:900,payment:1000,start:'2027-01-01',
  rateChanges:[{month:2,bps:2400}],months:3});
 assert.ok(r.rows[1].principalPaid<0);
 assert.ok(r.rows[1].balance>r.rows[0].balance);
});
test('Sondertilgung am Zinswechsel verkürzt Kredit und reduziert Kosten',()=>{
 const inputs={...baseline,rateChanges:[{month:61,bps:450,term:180}]};
 const r=scheduleLoan({...inputs,extras:[{month:61,cents:1000000}]});
 const compare=scheduleLoan(inputs);
 assert.ok(r.rows[60].balance<compare.rows[60].balance);
 assert.ok(r.interestTotal<compare.interestTotal);
});
test('Letzter Sondertilgungsbetrag wird auf Restschuld begrenzt',()=>{
 const r=scheduleLoan({principal:10000,annualBps:0,payment:4000,start:'2027-01-01',extras:[{month:1,cents:20000}]});
 assert.deepEqual([r.rows[0].regular,r.rows[0].extra,r.balance],[4000,6000,0]);
});
test('Rate und Sondertilgung werden auch bei negativer Restlaufzeitannahme als Centwerte summiert',()=>{
 const r=scheduleLoan({principal:90000,annualBps:0,payment:30000,start:'2027-01-01',
  extras:[{month:2,cents:10000},{month:2,cents:5000}]});
 assert.deepEqual(r.rows.map(x=>[x.regular,x.extra,x.balance]),[[30000,0,60000],[30000,15000,15000],[15000,0,0]]);
});
test('Zinsbindung endet einschließlich des angegebenen Tages',()=>{
 const r=scheduleLoan({...baseline,fixedUntil:'2027-02-27',rateChanges:[{month:2,bps:500}]});
 assert.equal(r.rows[1].date,'2027-02-28');
 assert.equal(r.rows[1].bps,500);
});
for(const [name,override] of [
 ['Zinsbindung unterschritten',{fixedUntil:'2027-02-28',rateChanges:[{month:2,bps:500}]}],
 ['Zinsbindung vor Start',{fixedUntil:'2027-01-01'}],
 ['Zinsbindung unmögliches Datum',{fixedUntil:'2028-02-30'}],
 ['mehrere Verträge zum selben Monat',{rateChanges:[{month:3,bps:500},{month:3,bps:600}]}],
 ['Zinswechsel vor erster Rate',{rateChanges:[{month:1,bps:500}]}],
 ['Zinswechsel außerhalb der Prognose',{rateChanges:[{month:601,bps:500}]}],
 ['Zinswechsel mit Teilmonat',{rateChanges:[{month:2.5,bps:500}]}],
 ['negativer Zinssatz nach Wechsel',{rateChanges:[{month:2,bps:-1}]}],
 ['neue Laufzeit endet nach Plan',{rateChanges:[{month:580,bps:500,term:50}]}],
 ['Anschlussfinanzierung ohne Laufzeit',{rateChanges:[{month:2,bps:500,term:0}]}],
 ['verbindliche Anschlussrate plus Laufzeit',{rateChanges:[{month:2,bps:500,term:12,payment:20000}]}],
 ['negative Anschlussrate',{rateChanges:[{month:2,bps:500,payment:-1000}]}],
 ['Laufzeit überschreitet Bruttolimit',{months:120,term:121}],
 ['unmöglicher Monatsstichtag',{start:'2027-02-29'}],
 ['Sondertilgung auf null',{extras:[{month:1,cents:0}]}],
 ['Sondertilgung außerhalb des Plans',{extras:[{month:601,cents:1}]}],
])test('Kreditplan verweigert '+name,()=>assert.throws(()=>scheduleLoan({...baseline,...override}),RangeError));

for(const [years,months] of [[10,120],[20,240],[30,360]])test('Liquidität berücksichtigt Kredite über '+years+' Jahre',()=>{
 const loan={...baseline,id:'a'};
 const result=forecast({start:'2027-01-01',months,opening:0,credits:[loan]});
 assert.equal(result.length,months);
 assert.equal(result[0].loans,-60598);
 if(months>240)assert.equal(result.at(-1).loans,0);
 else assert.ok(result.at(-1).loans<0);
});
test('Kreditvergleich ignoriert deaktivierte Altpläne trotz zukünftiger Raten',()=>{
 const r=forecast({start:'2027-01-01',months:120,opening:0,credits:[{...baseline,id:'a',inactive:true}]});
 assert.equal(r.at(-1).balance,0);
});
test('Prognose ordnet bestätigte Zahlung der Zinswechselrate centgenau zu',()=>{
 const loan={...baseline,id:'a',rateChanges:[{month:2,bps:500,payment:80000}]};
 const rows=[{id:'p',date:'2027-02-28',type:'out',cents:10000,loanId:'a',loanDate:'2027-02-28'}];
 const r=forecast({start:'2027-01-01',months:120,opening:0,credits:[loan],rows});
 assert.deepEqual([r[1].loans,r[1].booked,r[1].net],[-70000,-10000,-80000]);
});

test('Kreditvergleich verursacht keine zweite Zahlung in der Liquiditätsplanung',()=>{
 const loans=[{...baseline,id:'active'}, {...baseline,id:'comparison',annualBps:280,comparisonOnly:true}];
 const rows=forecast({start:baseline.start,months:12,opening:0,credits:loans});
 assert.equal(rows[0].loans,-60598);
 assert.notEqual(scheduleLoan(loans[1]).interestTotal,scheduleLoan(loans[0]).interestTotal);
});
