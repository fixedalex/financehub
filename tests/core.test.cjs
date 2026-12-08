const assert = require('node:assert/strict');
const {test} = require('node:test');
require('../core.js');
require('../ledger.js');
const {isoDate, addMonths, scheduleLoan, forecast, summarizeObject} = globalThis.FinanceHubCore;

for (const [label, value, expected] of [
 ['leap day', '2024-02-29', true], ['ordinary February', '2025-02-29', false],
 ['century exception', '1900-02-29', false], ['four-century exception', '2000-02-29', true],
 ['noncanonical month', '2025-2-01', false], ['zero day', '2025-01-00', false],
 ['30-day month', '2025-04-31', false], ['timestamp instead of date', '2025-01-01T00:00:00Z', false],
]) test('Date: ' + label, () => assert.equal(isoDate(value), expected));

for (const [label, start, months, expected] of [
 ['year rollover', '2025-12-31', 1, '2026-01-31'],
 ['ordinary February clamp', '2025-01-31', 1, '2025-02-28'],
 ['next due day recovers', '2025-01-31', 2, '2025-03-31'],
 ['backwards leap February', '2024-03-31', -1, '2024-02-29'],
 ['summer clock change', '2025-02-28', 2, '2025-04-28'],
]) test('Month: ' + label, () => assert.equal(addMonths(start, months), expected));

const loan = {principal:100000, annualBps:0, payment:30000, start:'2025-01-31', months:12};
test('Loan: final payment is the remaining balance', () => {
 const result=scheduleLoan(loan);
 assert.deepEqual(result.rows.map(r=>r.regular),[30000,30000,30000,10000]);
 assert.equal(result.balance,0);
});
test('Loan: annual interest rounds to cents once per month', () => {
 const result=scheduleLoan({...loan,principal:100100,annualBps:500,payment:10000});
 assert.equal(result.rows[0].interest,417);
 assert.equal(result.rows[0].principalPaid,9583);
 assert.equal(result.rows[0].balance,90517);
});
test('Loan: multiple special payments combine and cap at remaining balance', () => {
 const result=scheduleLoan({...loan,extras:[{month:1,cents:35000},{month:1,cents:40000}]});
 assert.equal(result.rows[0].extra,70000);
 assert.equal(result.rows.length,1);
});
test('Loan: negative amortization stays visible', () => {
 const result=scheduleLoan({...loan,annualBps:1200,payment:200,months:2});
 assert.equal(result.rows[0].principalPaid,-800);
 assert.ok(result.balance>loan.principal);
});
test('Loan: schedule preserves the accounting identity each month', () => {
 const result=scheduleLoan({...loan,annualBps:313,payment:10000,extras:[{month:3,cents:1234}]});
 let prior=loan.principal;
 for(const row of result.rows){
  assert.equal(prior+row.interest-row.regular-row.extra,row.balance);
  prior=row.balance;
 }
});
for(const [label, values] of [
 ['zero principal',{principal:0}], ['fractional cents',{payment:30.3}], ['negative rate',{annualBps:-1}],
 ['invalid start',{start:'2025-02-29'}], ['unbounded schedule',{months:601}],
 ['special payment outside term',{extras:[{month:13,cents:100}]}],
 ['nonpositive special payment',{extras:[{month:1,cents:0}]}],
]) test('Loan rejects '+label,()=>assert.throws(()=>scheduleLoan({...loan,...values}),RangeError));

const args={start:'2025-02-15',months:12,opening:5000};
const recurring={id:'r',type:'out',cents:1000,start:'2025-01-31',interval:1};
const contract={id:'c',cents:2400,start:'2025-01-20',interval:3};
test('Forecast: 12, 24 and 60 months have contiguous periods',()=>{
 for(const months of [12,24,60]){
  const projections=forecast({...args,months});
  assert.equal(projections.length,months);
  assert.equal(projections.at(-1).month,addMonths('2025-02-01',months-1).slice(0,7));
 }
});
test('Forecast: rule only occurs on or after the start day',()=>{
 const result=forecast({...args,rules:[recurring,{...recurring,id:'s',start:'2025-02-01'}]});
 assert.equal(result[0].recurring,-1000);
 assert.equal(result[1].recurring,-2000);
});
test('Forecast: already generated recurrence is counted as a booking only',()=>{
 const result=forecast({...args,rules:[recurring],rows:[{id:'r-2025-02-28',date:'2025-02-28',cents:1000,type:'out'}]});
 assert.equal(result[0].booked,-1000);
 assert.equal(result[0].recurring,0);
});
test('Forecast: quarterly contract ends before next date and rate changes take effect',()=>{
 const result=forecast({...args,contracts:[{...contract,end:'2025-07-19',changes:[{date:'2025-04-15',cents:3000}]}]});
 assert.deepEqual(result.slice(0,6).map(x=>x.contracts),[0,0,-3000,0,0,0]);
});
test('Forecast: linked invoice replaces a contract charge for the payment month',()=>{
 const result=forecast({...args,contracts:[contract],docs:[{contractId:'c',invoice:{status:'open',due:'2025-04-21',amount:2500}}]});
 assert.equal(result[2].contracts,0);
 assert.equal(result[2].invoices,-2500);
});
test('Forecast: deduplicates a contract that is scheduled through a rule',()=>{
 const result=forecast({...args,contracts:[{...contract,ruleId:'r'}],rules:[recurring]});
 assert.equal(result[2].contracts,0);
 assert.equal(result[2].recurring,-1000);
});
test('Forecast: overdue or undated unpaid items use the opening month',()=>{
 const result=forecast({...args,docs:[
  {invoice:{status:'open',due:'2025-01-01',amount:100}},
  {invoice:{status:'open',due:'',amount:200}},
  {invoice:{status:'paid',due:'2025-02-20',amount:200}},
 ]});
 assert.equal(result[0].invoices,-300);
 assert.equal(result[0].balance,4700);
});
test('Forecast: opening balance and signed booked cash flows stay in integer cents',()=>{
 const result=forecast({...args,opening:-500,rows:[
  {date:'2025-02-13',type:'out',cents:1000},{date:'2025-02-18',type:'in',cents:1500},
  {date:'2025-03-01',type:'out',cents:1100},
 ]});
 assert.deepEqual(result.slice(0,2).map(p=>p.balance),[1000,-100]);
});
test('Forecast: future, inactive and undated contracts do not create phantom costs',()=>{
 const result=forecast({...args,contracts:[
  {...contract,inactive:true},{...contract,start:''},{...contract,start:'2030-01-01'},
 ]});
 assert.equal(result.every(row=>row.contracts===0),true);
});
test('Forecast: overflow is reported',()=>{
 assert.throws(()=>forecast({...args,opening:Number.MAX_SAFE_INTEGER,
  rows:[{date:'2025-02-15',type:'in',cents:1}]}),RangeError);
});
test('Object: filters by stable object, year, dates, types and positive cents',()=>{
 const rows=[
  {property:'one',date:'2025-01-02',type:'in',cents:1500},
  {property:'one',date:'2025-01-20',type:'out',cents:200},
  {property:'one',date:'2025-02-01',type:'out',cents:300},
  {property:'one',date:'2024-01-02',type:'in',cents:900},
  {property:'two',date:'2025-01-02',type:'in',cents:700},
  {property:'one',date:'2025-02-31',type:'in',cents:2000},
  {property:'one',date:'2025-01-20',type:'unknown',cents:900},
 ];
 assert.deepEqual(summarizeObject(rows,'one','property','2025'),{
  incoming:1500,outgoing:500,net:1000,months:[['2025-01',{in:1500,out:200}],['2025-02',{in:0,out:300}]],
 });
});
test('Object: empty data has zero totals and no fictitious points',()=>{
 assert.deepEqual(summarizeObject([],'one','vehicleId','2025'),{incoming:0,outgoing:0,net:0,months:[]});
});
