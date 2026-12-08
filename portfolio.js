'use strict';

globalThis.FinanceHubPortfolio = (() => {
 const SCALE=1000000n;
 const asCents=value=>Number.isSafeInteger(value)&&value>=0;
 const classes=['Aktien','ETFs','Anleihen','Immobilien','Liquidität','Sonstiges'];
 const rounded=(a,b)=>(a+b/2n)/b;
 function checked(value){
  const n=Number(value);
  if(!Number.isSafeInteger(n))throw new RangeError('Portfolio-Betrag außerhalb des Cent-Bereichs.');
  return n;
 }
 function quantity(text){
  const match=String(text).trim().match(/^(\d+)(?:[,.](\d{1,6}))?$/);
  if(!match||match[1].length>9)throw new RangeError('Stückzahl mit bis zu sechs Nachkommastellen eingeben.');
  const result=checked(BigInt(match[1])*SCALE+BigInt((match[2]||'').padEnd(6,'0')));
  if(!result)throw new RangeError('Stückzahl muss größer als null sein.');
  return result;
 }
 function position(asset,asOf){
  if(!asset||!classes.includes(asset.assetClass)||!FinanceHubCore.isoDate(asOf)||
     !Array.isArray(asset.events)||!Array.isArray(asset.quotes)||!asCents(asset.annualDividend??0))
   throw new RangeError('Ungültiger Vermögenswert.');
  const lots=[];
  let first=0,units=0n,realized=0n,dividends=0n;
  const events=[...asset.events].sort((a,b)=>a.date.localeCompare(b.date));
  for(const event of events){
   if(!FinanceHubCore.isoDate(event.date)||!asCents(event.cents)||!event.cents||
      !['buy','sell','dividend'].includes(event.type))throw new RangeError('Ungültige Portfoliobewegung.');
   if(event.date>asOf)continue;
   if(event.type==='dividend'){dividends+=BigInt(event.cents);continue}
   if(!Number.isSafeInteger(event.units)||event.units<=0)throw new RangeError('Ungültige Stückzahl.');
   const amount=BigInt(event.units);
   if(event.type==='buy'){
    lots.push({remaining:amount,basis:BigInt(event.cents)});
    units+=amount;continue;
   }
   if(amount>units)throw new RangeError('Verkauf überschreitet verfügbaren Bestand.');
   units-=amount;
   let remainder=amount,cost=0n;
   while(remainder>0){
    const lot=lots[first],taken=lot.remaining<=remainder?lot.remaining:remainder;
    const allocated=rounded(lot.basis*taken,lot.remaining);
    cost+=allocated;
    lot.basis-=allocated;lot.remaining-=taken;remainder-=taken;
    if(!lot.remaining)first++;
   }
   realized+=BigInt(event.cents)-cost;
  }
  let quote=null;
  const quotedDates=new Set();
  for(const item of asset.quotes){
   if(!FinanceHubCore.isoDate(item.date)||!asCents(item.cents)||quotedDates.has(item.date))
    throw new RangeError('Pro Stichtag ist genau eine gültige Kursbewertung möglich.');
   quotedDates.add(item.date);
   if(item.date<=asOf&&(!quote||item.date>quote.date))quote=item;
  }
  const basis=lots.slice(first).reduce((sum,lot)=>sum+lot.basis,0n);
  const market=units===0n?0:quote?checked(rounded(BigInt(quote.cents)*units,SCALE)):null;
  return {units:checked(units),basis:checked(basis),market,realized:checked(realized),dividends:checked(dividends),
   unrealized:market===null?null:checked(BigInt(market)-basis),quote,
   forwardDividend:checked(rounded(BigInt(asset.annualDividend??0)*units,SCALE))};
 }
 function summarize(assets,asOf){
  const totals={market:0,realized:0,dividends:0,unrealized:0,forwardDividend:0,unpriced:0};
  const allocation=new Map();
  const positions=assets.map(asset=>{
   const value=position(asset,asOf);
   if(value.market===null)totals.unpriced++;
   else{
    allocation.set(asset.assetClass,checked((allocation.get(asset.assetClass)||0)+value.market));
    totals.market=checked(totals.market+value.market);
    totals.unrealized=checked(totals.unrealized+value.unrealized);
   }
   for(const name of ['realized','dividends','forwardDividend'])totals[name]=checked(totals[name]+value[name]);
   return {id:asset.id,name:asset.name,...value};
  });
  return {positions,totals,allocation:[...allocation].map(([assetClass,market])=>
   ({assetClass,market,share:totals.market?market/totals.market:0}))};
 }
 function history(assets,asOf,months=24){
  if(!Number.isInteger(months)||months<1||months>60||!FinanceHubCore.isoDate(asOf))throw new RangeError('Ungültiger Portfoliozeitraum.');
  const first=asOf.slice(0,7)+'-01';
  return Array.from({length:months},(_,i)=>{
   const next=FinanceHubCore.addMonths(first,1-months+i), after=FinanceHubCore.addMonths(next,1);
   const end=new Date(after+'T00:00:00Z');end.setUTCDate(0);
   const close=i===months-1?asOf:end.toISOString().slice(0,10);
   const {totals}=summarize(assets,close);
   return {date:close,market:totals.market,unpriced:totals.unpriced,realized:totals.realized,dividends:totals.dividends};
  });
 }
 return Object.freeze({classes,quantity,position,summarize,history});
})();
