const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../core.js');
require('../ledger.js');
const C=globalThis.FinanceHubCore,L=globalThis.FinanceHubLedger;
const asOf='2025-03-01';
const bill=(fields={},doc={})=>({id:'i',...doc,invoice:{status:'open',amount:12000,due:'2025-03-10',...fields}});
const credit=(amount=3000,doc={})=>({id:'g',...doc,invoice:{status:'open',amount,meta:{kind:'Gutschrift / Erstattung'}}});
const row=(fields={})=>({id:'b',type:'out',cents:10000,date:asOf,documentId:'i',...fields});
const loan={id:'l',principal:100000,annualBps:0,payment:30000,start:'2025-03-31',months:12};
const forecast=(options={})=>C.forecast({start:asOf,months:12,opening:100000,...options});
const due=(d,rows=[],docs=[d])=>L.pendingPayments(d,L.index(docs,rows),asOf);

for(const [label,value,expectation] of [
 ['zero','0',0],['whole euros','150',15000],['single fractional digit','1,2',120],
 ['decimal dot','350.12',35012],['decimal comma','999,07',99907],['leading zeroes','00009,04',904],
 ['whitespace around amount','  31,02  ',3102],['smallest cent','0.01',1],
 ['largest exact JavaScript amount','90071992547409.91',Number.MAX_SAFE_INTEGER],
 ['non-breaking whitespace at edges','\u00a012,50\u00a0',1250],
])test('Euro-Eingabe: '+label,()=>assert.equal(L.parseEuros(value),expectation));
for(const [label,value] of [
 ['empty',''],['only spaces',' '],['signed negative','-0.01'],['leading plus','+3'],['fraction without whole','.50'],
 ['trailing separator','1.'],['extra cents','1,999'],['scientific notation','1e2'],['hexadecimal','0x10'],
 ['German grouping','1.234,56'],['English grouping','1,234.56'],['receipt suffix','2,30 EUR'],
 ['whitespace inside','12 30'],['line break inside','1\n2'],['NaN',NaN],['infinity',Infinity],
 ['next unsafe cent','90071992547409.92'],['null',null],
])test('Euro-Eingabe verweigert '+label,()=>assert.throws(()=>L.parseEuros(value),RangeError));

const rateA='2025-03-10',rateB='2025-04-15';
for(const [label,text,amount,expected] of [
 ['empty plan', '',12000,[]],
 ['one rate','2025-03-10;120',12000,[{date:rateA,cents:12000}]],
 ['two rates',rateA+';20\n'+rateB+';100',12000,[{date:rateA,cents:2000},{date:rateB,cents:10000}]],
 ['unsorted with blanks',rateB+';119,99\r\n\r\n'+rateA+';0.01',12000,[{date:rateA,cents:1},{date:rateB,cents:11999}]],
 ['cent exact despite binary floating point',rateA+';0.1\n'+rateB+';0.2',30,[{date:rateA,cents:10},{date:rateB,cents:20}]],
 ['leap-day installment','2024-02-29;1',100,[{date:'2024-02-29',cents:100}]],
])test('Ratenplan: '+label,()=>assert.deepEqual(L.installments(text,amount),expected));
for(const [label,text,amount] of [
 ['over invoice',rateA+';120.01',12000],['under invoice',rateA+';119.99',12000],
 ['duplicate date',rateA+';20\n'+rateA+';100',12000],['nonexistent day','2025-04-31;120',12000],
 ['non-leap February','2025-02-29;120',12000],['ambiguous date','03/10/2025;120',12000],
 ['date with time',rateA+'T03:00:00Z;120',12000],['signed installment',rateA+';-120',12000],
 ['zero amount',rateA+';0',0],['no gross amount',rateA+';10',undefined],
 ['extra column',rateA+';120;EUR',12000],['no separator',rateA+' 120',12000],
 ['three decimals',rateA+';120.000',12000],['unsafe cent total',rateA+';90071992547409.92',12000],
 ['beyond 120 entries',Array.from({length:121},(_,i)=>C.addMonths(rateA,i)+';1').join('\n'),12100],
])test('Ratenplan verweigert '+label,()=>assert.throws(()=>L.installments(text,amount),RangeError));

const paidScenarios=[
 ['new invoice',bill(),[],[],[12000,0,0,12000,0]],
 ['partial outflow',bill(),[row()],[],[12000,10000,0,2000,0]],
 ['cash reaches total',bill(),[row({cents:12000})],[],[12000,12000,0,0,0]],
 ['overpayment exposed',bill(),[row({cents:12001})],[],[12000,12001,0,0,1]],
 ['incorrect income direction',bill(),[row({type:'in'})],[],[12000,0,0,12000,0]],
 ['other document',bill(),[row({documentId:'j'})],[],[12000,0,0,12000,0]],
 ['legacy untagged link',bill({bookingId:'b'}),[row({documentId:''})],[],[12000,10000,0,2000,0]],
 ['legacy-tagged payment counted once',bill({bookingId:'b'}),[row()],[],[12000,10000,0,2000,0]],
 ['legacy link points to other document',bill({bookingId:'b'}),[row({documentId:'j'})],[],[12000,0,0,12000,0]],
 ['two cash payments',bill(),[row({cents:7000}),row({id:'c',cents:3000})],[],[12000,10000,0,2000,0]],
 ['credit assigned to invoice',bill(),[],[credit(3000,{creditFor:'i',creditAllocation:3000})],[12000,0,3000,9000,0]],
 ['credit assigned elsewhere',bill(),[],[credit(3000,{creditFor:'j',creditAllocation:3000})],[12000,0,0,12000,0]],
 ['credit with part paid in cash',bill(),[row({cents:4000})],[credit(9000,{creditFor:'i',creditAllocation:5000})],[12000,4000,5000,3000,0]],
 ['cash refund',credit(),[row({type:'in',documentId:'g',cents:2200})],[],[3000,2200,0,800,0]],
 ['debit is not a refund',credit(),[row({documentId:'g',cents:2200})],[],[3000,0,0,3000,0]],
 ['credit both refunded and allocated',credit(3000,{creditFor:'i',creditAllocation:900}),[row({type:'in',documentId:'g',cents:2100})],[],[3000,2100,900,0,0]],
 ['legacy bad invoice amount not treated as cash',bill({amount:NaN}),[],[],[0,0,0,0,0]],
 ['negative transaction does not reduce settlement',bill(),[row({cents:-100})],[],[12000,0,0,12000,0]],
];
for(const [label,doc,rows,extra,want] of paidScenarios)test('Belegsaldo: '+label,()=>{
 const s=L.settlement(doc,L.index([doc,...extra],rows));
 assert.deepEqual([s.gross,s.cash,s.applied,s.remaining,s.over],want);
});

const tracked=bill({tracked:true});
for(const [label,doc,rows,status,paidDate] of [
 ['untouched invoice',bill(),[],'open',''],
 ['unfinished split',tracked,[row({cents:3000})],'open',''],
 ['full split uses most recent payment',tracked,[row({cents:8000,date:'2025-03-01'}),row({id:'r',cents:4000,date:'2025-03-04'})],'paid','2025-03-04'],
 ['deleting tracked row reopens',bill({status:'paid',tracked:true,paidDate:'2025-03-01'}),[],'open',''],
 ['legacy paid annotation preserved',bill({status:'paid',paidDate:'2025-01-21'}),[],'paid','2025-01-21'],
 ['unknown status preserved',bill({status:''}),[],'',undefined],
 ['refund can be closed',credit(),[row({type:'in',documentId:'g',cents:3000})],'paid',asOf],
])test('Belegstatus: '+label,()=>{
 const i=L.updateStatuses([doc],rows)[0].invoice;
 assert.equal(i.status,status);assert.equal(i.paidDate,paidDate);
});
test('Belegstatus verweigert Überzahlung atomar',()=>{
 assert.throws(()=>L.updateStatuses([tracked],[row({cents:12001})]),RangeError);
 assert.equal(tracked.invoice.status,'open');
});
test('Gutschriftzuordnung bewegt kein Geld und schließt Rechnung',()=>{
 const invoice=bill({amount:3000,tracked:true}),note=credit(3000,{creditFor:'i',creditAllocation:3000});
 const [a,b]=L.updateStatuses([invoice,note],[]);
 assert.equal(a.invoice.status,'paid');assert.equal(b.invoice.status,'paid');assert.equal(a.invoice.paidDate,'');
});
test('Entfernte Gutschrift öffnet erfasste Rechnung erneut',()=>{
 assert.equal(L.updateStatuses([bill({status:'paid',tracked:true,amount:3000})],[])[0].invoice.status,'open');
});

for(const [label,fields,doc,remaining,want] of [
 ['unassigned debit',{documentId:''},bill(),12000,true],
 ['unassigned refund',{type:'in',documentId:''},credit(12000),12000,true],
 ['wrong direction on receipt',{type:'in',documentId:''},bill(),12000,false],
 ['wrong direction on credit note',{documentId:''},credit(12000),12000,false],
 ['already assigned',{},bill(),12000,false],
 ['future bookkeeping',{documentId:'',date:'2025-04-01'},bill(),12000,false],
 ['invalid date',{documentId:'',date:'2025-02-29'},bill(),12000,false],
 ['past eligible split',{documentId:'',date:'2025-02-28',cents:13},bill(),12000,true],
 ['over open remainder',{documentId:'',cents:12001},bill(),12000,false],
 ['zero movement',{documentId:'',cents:0},bill(),12000,false],
])test('Zuordnungsvorschlag: '+label,()=>assert.equal(L.paymentCandidate(row(fields),doc,remaining,asOf),want));

const plan=[{date:rateA,cents:3000},{date:rateB,cents:9000}];
for(const [label,doc,rows,extras,want] of [
 ['first installment open',bill({installments:plan}),[],[],[{date:rateA,cents:-3000},{date:rateB,cents:-9000}]],
 ['payment subtracts from first installment',bill({installments:plan}),[row({cents:1000})],[],[{date:rateA,cents:-2000},{date:rateB,cents:-9000}]],
 ['payment spans installments',bill({installments:plan}),[row({cents:4000})],[],[{date:rateB,cents:-8000}]],
 ['exact first installment leaves second',bill({installments:plan}),[row({cents:3000})],[],[{date:rateB,cents:-9000}]],
 ['legacy full payment omitted',bill({status:'paid'}),[],[],[]],
 ['undated subject due now',bill({due:''}),[],[],[{date:asOf,cents:-12000}]],
 ['late installment moves to opening date',bill({installments:[{date:'2024-12-01',cents:12000}]}),[],[],[{date:asOf,cents:-12000}]],
 ['offset settles part without cash',bill(),[],[credit(5000,{creditFor:'i',creditAllocation:5000})],[{date:rateA,cents:-7000}]],
 ['unconfirmed credit note has no cash forecast',credit(),[],[],[]],
 ['confirmed refund forecast',{...credit(),invoice:{...credit().invoice,expectedRefund:rateA}},[],[],[{date:rateA,cents:3000}]],
 ['assigned credit not also planned as refund',credit(3000,{creditFor:'i',creditAllocation:3000}),[],[],[]],
 ['recorded cash refund subtracts',{...credit(),invoice:{...credit().invoice,expectedRefund:asOf}},[row({type:'in',documentId:'g',cents:2000})],[],[{date:asOf,cents:1000}]],
 ['nonpayable document skipped',bill({meta:{kind:'Steuerbescheid'}}),[],[],[]],
])test('Offene Zahlungen: '+label,()=>assert.deepEqual(due(doc,rows,[doc,...extras]),want));

for(const [label,options,want] of [
 ['baseline term',[loan],[-30000,-30000,-30000,-10000]],
 ['extra payment shortens term',[{...loan,extras:[{month:1,cents:25000}]}],[-55000,-30000,-15000,0]],
 ['inactive credit excluded',[{...loan,inactive:true}],[0,0,0,0]],
 ['future start',[{...loan,start:'2025-05-01'}],[0,0,-30000,-30000]],
 ['smaller credit caps first installment',[{...loan,principal:5000}],[-5000,0,0,0]],
 ['part payment in advance',[loan,[row({date:'2025-02-01',loanId:'l',loanDate:'2025-03-31',cents:10000})]],[-20000,-30000,-30000,-10000]],
 ['prepaid full installment',[loan,[row({date:'2025-02-01',loanId:'l',loanDate:'2025-03-31',cents:30000})]],[0,-30000,-30000,-10000]],
 ['other facility not credited',[loan,[row({loanId:'other',loanDate:'2025-03-31'})]],[-30000,-30000,-30000,-10000]],
 ['wrong posting sign not credited',[loan,[row({type:'in',loanId:'l',loanDate:'2025-03-31'})]],[-30000,-30000,-30000,-10000]],
 ['dated plan row no historical inference',[{...loan,start:'2025-02-01'}],[-30000,-30000,-10000,0]],
 ['second installment prepaid',[loan,[row({loanId:'l',loanDate:'2025-04-30',cents:30000})]],[-30000,0,-30000,-10000]],
 ['unrelated scheduled date not consumed',[loan,[row({loanId:'l',loanDate:'2025-03-15'})]],[-30000,-30000,-30000,-10000]],
 ['mixed loans additive',[loan,{...loan,id:'second',principal:5500}],[-35500,-30000,-30000,-10000]],
])test('Kredit in Prognose: '+label,()=>{
 const rows=Array.isArray(options.at(-1))?options.at(-1):[];
 const credits=Array.isArray(options.at(-1))?options.slice(0,-1):options;
 assert.deepEqual(forecast({credits,rows}).slice(0,4).map(x=>x.loans),want);
});
test('Tatsächliche künftige Kreditbuchung und offene Rate werden zusammen nur einmal belastet',()=>{
 const result=forecast({credits:[loan],rows:[row({date:'2025-03-28',cents:11000,loanId:'l',loanDate:'2025-03-31'})]});
 assert.equal(result[0].loans,-19000);
 assert.equal(result[0].booked,-11000);
 assert.equal(result[0].net,-30000);
});
test('Kreditprognose deckt auch das Ende eines 60-Monats-Horizonts ab',()=>{
 const c={...loan,principal:900000,payment:10000,months:100,start:'2029-12-31'};
 const result=forecast({months:60,credits:[c]});
 assert.deepEqual(result.slice(-4).map(r=>r.loans),[0,-10000,-10000,-10000]);
});
test('Zins halber Cent rundet exakt auf',()=>{
 const result=C.scheduleLoan({...loan,principal:1,annualBps:60000/10,payment:1,months:1});
 assert.equal(result.rows[0].interest,0);
 const atHalf=C.scheduleLoan({...loan,principal:10,annualBps:6000,payment:1,months:1});
 assert.equal(atHalf.rows[0].interest,1);
});

const p={id:'p',cost:1200000};
const prop=(type,cents,extra={})=>row({property:'p',type,cents,...extra});
const metrics=(r,property=p)=>L.propertyMetrics(r,property,'2025');
for(const [label,rows,key,want] of [
 ['rent category compatibility',[prop('in',10000,{category:'Mieteinnahmen'})],'rent',10000],
 ['new rent classification',[prop('in',28000,{propertyCostType:'rent'})],'rent',28000],
 ['other income is not rent',[prop('in',6000,{category:'Zinsen'})],'rent',0],
 ['refund independent of rent',[prop('in',500,{settlementKind:'refund'})],'refunds',500],
 ['refund has positive cash flow',[prop('out',1000),prop('in',500,{propertyCostType:'refund'})],'equityCash',-500],
 ['merely tagged loan is treated as debt service',[prop('out',2700,{loanId:'l',propertyCostType:'maintenance'})],'debtService',2700],
 ['pre-debt result adds debt service back once',[prop('out',1100,{loanId:'l'}),prop('in',6000)],'beforeDebt',6000],
 ['another object excluded',[prop('out',500,{property:'other'})],'outgoing',0],
 ['another tax year excluded',[prop('out',500,{date:'2024-12-31'})],'outgoing',0],
 ['invalid record date skipped',[prop('out',500,{date:'2025-02-31'})],'outgoing',0],
 ['cost classification buckets',[prop('out',100,{propertyCostType:'operating'}),prop('out',400,{propertyCostType:'maintenance'}),prop('out',1000,{propertyCostType:'acquisition'}),prop('out',5)],'costs',{operating:100,maintenance:400,acquisition:1000,other:5}],
 ['gross yield on actual purchase price',[prop('in',120000,{propertyCostType:'rent'})],'grossYield',0.1],
 ['cash yield after cash expenses',[prop('in',120000),prop('out',60000)],'cashYield',0.05],
])test('Immobilienergebnis: '+label,()=>{
 const value=metrics(rows)[key];
 assert.deepEqual(key==='costs'?{...value}:value,want);
});
test('Rendite bleibt ohne Anschaffungswert leer',()=>assert.equal(metrics([prop('in',100)],{...p,cost:0}).cashYield,null));
test('Jahresbewertung ignoriert späteren Stichtag und ungültige Einträge',()=>{
 const value=metrics([],{...p,valuations:[{date:'2026-01-01',cents:3},{date:'2025-12-01',cents:2},{date:'2025-12-32',cents:5},{date:'2024-12-31',cents:1}]}).valuation;
 assert.deepEqual(value,{date:'2025-12-01',cents:2});
});

test('Vertragsrechnung mit Raten blockiert Vertragsprognose in den betreffenden Monaten',()=>{
 const c={id:'contract',cents:2000,start:'2025-03-10',interval:1};
 const d=bill({installments:plan},{contractId:c.id});
 assert.deepEqual(forecast({contracts:[c],docs:[d]}).slice(0,3).map(x=>[x.contracts,x.invoices]),[[0,-3000],[0,-9000],[-2000,0]]);
});

for(const [label,docs,rows,expected] of [
 ['matching gross', [bill({installments:plan})], [], null],
 ['incorrect sum', [bill({installments:[{date:rateA,cents:1}]})], [], /Ratensumme/],
 ['ambiguous sort position',[bill({installments:[{date:rateB,cents:6000},{date:rateA,cents:6000}]})],[],/Rate/],
 ['refund plan attached to invoice',[bill({expectedRefund:rateA})],[],/Erstattungsplan/],
 ['credit target missing',[credit(5000,{creditFor:'missing',creditAllocation:5000})],[],/Gutschriftverrechnung/],
 ['refund row attached to invoice',[bill()],[row({type:'in',settlementKind:'refund'})],/Zahlungszuordnung/],
 ['combined credits exceed balance',[bill(),credit(12000,{creditFor:'i',creditAllocation:12000})],[row({cents:10000})],/Überzahlung/],
])test('Wiederherstellungsvalidierung: '+label,()=>{
 if(expected)assert.throws(()=>L.validatePaymentRecords(docs,rows),expected);
 else assert.doesNotThrow(()=>L.validatePaymentRecords(docs,rows));
});

test('Ein Belegrest mit eindeutiger Kreditverknüpfung wird nur einmal prognostiziert',()=>{
 const docs=[bill({amount:30000,due:'2025-03-31'})];
 const rows=[row({date:'2025-03-20',loanId:'l',loanDate:'2025-03-31',cents:10000})];
 const first=forecast({credits:[loan],docs,rows})[0];
 assert.deepEqual([first.loans,first.invoices,first.booked,first.net],[0,-20000,-10000,-30000]);
});
test('Niedrigerer Belegrest verdrängt nur den überlappenden Teil der Prognoserate',()=>{
 const docs=[bill({amount:20000,due:'2025-03-31'})];
 const rows=[row({date:'2025-03-20',loanId:'l',loanDate:'2025-03-31',cents:10000})];
 const first=forecast({credits:[loan],docs,rows})[0];
 assert.deepEqual([first.loans,first.invoices,first.booked,first.net],[-10000,-10000,-10000,-30000]);
});
