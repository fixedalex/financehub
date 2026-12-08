'use strict';

globalThis.FinanceHubScenarios = (() => {
 const horizons=[1,5,10,20,30];
 const validBps=value=>Number.isInteger(value)&&value>=-9900&&value<=10000;
 const nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
 function safe(cents){
  if(!Number.isSafeInteger(cents))throw new RangeError('Szenario überschreitet den Cent-Bereich.');
  return cents;
 }
 function grow(value,bps){
  return safe(Number((BigInt(value)*BigInt(10000+bps)+5000n)/10000n));
 }
 function validate(s){
  if(!s||!horizons.includes(s.years)||!FinanceHubCore.isoDate(s.start)||!s.start.endsWith('-01')||
     !Number.isSafeInteger(s.liquid)||!['income','expenses','investment','invested'].every(k=>nonnegative(s[k]))||
     !['inflation','incomeBps','returnBps'].every(k=>validBps(s[k]))||
     !Array.isArray(s.purchases)||!Array.isArray(s.goals)||typeof s.includeBaseline!=='boolean')
   throw new RangeError('Szenarioannahmen prüfen.');
  const stop=FinanceHubCore.addMonths(s.start,s.years*12);
  for(const item of [...s.purchases,...s.goals]){
   if(!item||typeof item.name!=='string'||!item.name.trim()||!FinanceHubCore.isoDate(item.date)||
      !nonnegative(item.cents)||!item.cents)
    throw new RangeError('Anschaffung oder Sparziel ungültig.');
   if(item.date<s.start||item.date>=stop)throw new RangeError('Termin liegt außerhalb des Szenarios.');
  }
 }
 function project(s,context={}){
  validate(s);
  const length=s.years*12;
  const events=new Map(),goals=new Map();
  for(const [items,index] of [[s.purchases,events],[s.goals,goals]]){
   for(const item of [...items].sort((a,b)=>a.date.localeCompare(b.date))){
    const key=item.date.slice(0,7);
    if(!index.has(key))index.set(key,[]);
    index.get(key).push(item);
   }
  }
  const plan=s.includeBaseline?FinanceHubCore.forecast({...context,start:s.start,months:length,opening:0}):null;
  const rate=Math.expm1(Math.log1p(s.returnBps/10000)/12);
  const months=[],goalsResult=[];
  let {liquid,invested,income,expenses,investment}=s,firstGap=liquid<0?s.start.slice(0,7):null,reserved=0;
  let deflator=1,minimum=liquid;
  for(let i=0;i<length;i++){
   if(i>0&&i%12===0){
    income=grow(income,s.incomeBps);expenses=grow(expenses,s.inflation);
    investment=grow(investment,s.inflation);
    deflator*=1+s.inflation/10000;
   }
   const key=FinanceHubCore.addMonths(s.start,i).slice(0,7);
   const purchase=(events.get(key)||[]).reduce((sum,item)=>safe(sum+item.cents),0);
   const existing=plan?.[i].net||0;
   // Returns accrue on opening invested assets. New contributions are credited at month end.
   const earned=safe(Math.round(invested*rate));
   invested=safe(invested+earned+investment);
   liquid=safe(liquid+existing+income-expenses-investment-purchase);
   for(const target of goals.get(key)||[]){
    const available=Math.max(0,liquid-reserved),met=available>=target.cents;
    if(met)reserved=safe(reserved+target.cents);
    goalsResult.push({...target,met,available});
   }
   const free=safe(liquid-reserved);
   if(free<0&&!firstGap)firstGap=key;
   minimum=Math.min(minimum,free);
   const realLiquid=safe(Math.round(liquid/deflator));
   months.push({month:key,existing,income,expenses,investment,purchase,earned,invested,liquid,free,realLiquid});
  }
  return {months,goals:goalsResult,firstGap,minimum,last:months.at(-1)};
 }
 return Object.freeze({horizons,validate,project});
})();
