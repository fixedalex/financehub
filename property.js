'use strict';

globalThis.FinanceHubProperty = (() => {
 const date=value=>FinanceHubCore.isoDate(value);
 const cents=value=>Number.isSafeInteger(value)&&value>=0;
 const signed=(value,label='Betrag')=>{
  if(!Number.isSafeInteger(value))throw new RangeError(label+' liegt außerhalb des Cent-Bereichs.');
  return value;
 };
 const monthStart=value=>date(value)&&value.endsWith('-01');

 function validateRental(profile){
  if(!profile||typeof profile.propertyId!=='string'||!profile.propertyId||
     !['equity','operating','reserve'].every(key=>cents(profile[key]))||!Array.isArray(profile.leases))
   throw new RangeError('Ungültiges Objektprofil.');
  const byUnit=new Map();
  for(const lease of profile.leases){
   if(!lease||typeof lease.unitId!=='string'||!lease.unitId||!monthStart(lease.from)||
      lease.until!==''&&(!monthStart(lease.until)||lease.until<=lease.from)||!cents(lease.rent)||
      !cents(lease.utilities))throw new RangeError('Mietzeitraum, Einheit oder Betrag ungültig.');
   if(!byUnit.has(lease.unitId))byUnit.set(lease.unitId,[]);
   byUnit.get(lease.unitId).push(lease);
  }
  for(const leases of byUnit.values()){
   leases.sort((a,b)=>a.from.localeCompare(b.from));
   for(let i=1;i<leases.length;i++){
    if(!leases[i-1].until||leases[i-1].until>leases[i].from)
     throw new RangeError('Mietzeiträume derselben Einheit überschneiden sich.');
   }
  }
  return byUnit;
 }

 function rentalYear(property,profile,year,loans=[],rows=[]){
  if(!/^\d{4}$/.test(String(year))||Number(year)<1900||Number(year)>9998)throw new RangeError('Ungültiges Auswertungsjahr.');
  const byUnit=validateRental(profile);
  if(property.id!==profile.propertyId)throw new RangeError('Objektprofil gehört zu einer anderen Immobilie.');
  const units=property.units||[];
  const known=new Set(units.map(u=>u.id));
  if([...byUnit.keys()].some(id=>!known.has(id)))throw new RangeError('Wohneinheit im Mietplan fehlt.');
  const months=Array.from({length:12},(_,i)=>({
   date:FinanceHubCore.addMonths(year+'-01-01',i),rent:0,utilities:0,occupied:0,debt:0,
  }));
  for(const row of months){
   for(const unit of units){
    const lease=byUnit.get(unit.id)?.find(item=>item.from<=row.date&&(!item.until||row.date<item.until));
    if(!lease)continue;
    row.occupied++;
    row.rent=signed(row.rent+lease.rent);
    row.utilities=signed(row.utilities+lease.utilities);
   }
  }
  for(const loan of loans.filter(item=>item.property===property.id&&FinanceHubCore.isPlannedLoan(item))){
   for(const payment of FinanceHubCore.scheduleLoan(loan).rows){
    if(payment.date.startsWith(year+'-')){
     const item=months[Number(payment.date.slice(5,7))-1];
     item.debt=signed(item.debt+payment.regular+payment.extra);
    }
   }
  }
  const total=name=>months.reduce((sum,row)=>signed(sum+row[name]),0);
  const rent=total('rent'),utilities=total('utilities'),occupied=total('occupied'),capacity=units.length*12,debt=total('debt');
  const operating=signed(profile.operating*12),reserve=signed(profile.reserve*12);
  const incomeBeforeDebt=signed(rent-operating-reserve),cash=signed(incomeBeforeDebt-debt);
  const history=FinanceHubLedger.propertyMetrics(rows,property,year);
  return {months,rent,utilities,occupied,capacity,vacancy:capacity?1-occupied/capacity:null,
   operating,reserve,debt,incomeBeforeDebt,cash,
   grossYield:property.cost>0?rent/property.cost:null,
   netYield:property.cost>0?incomeBeforeDebt/property.cost:null,
   equityYield:profile.equity>0?cash/profile.equity:null,history};
 }

 function sale(property,profile,loans,{date:closing,price,feeBps,other,interim=0}){
  if(!date(closing)||!cents(price)||!cents(other)||!Number.isSafeInteger(interim)||
     !Number.isInteger(feeBps)||feeBps<0||feeBps>10000)
   throw new RangeError('Verkaufsannahmen prüfen.');
  validateRental(profile);
  if(property.id!==profile.propertyId)throw new RangeError('Objektprofil gehört zu einer anderen Immobilie.');
  let debt=0;
  for(const loan of loans.filter(item=>item.property===property.id&&FinanceHubCore.isPlannedLoan(item))){
   const balance=FinanceHubCore.scheduleLoan(loan).rows.filter(row=>row.date<=closing).at(-1)?.balance ?? loan.principal;
   debt=signed(debt+balance);
  }
  const fee=Number((BigInt(price)*BigInt(feeBps)+5000n)/10000n);
  const proceeds=signed(price-fee-other-debt);
  const gain=signed(proceeds+interim-profile.equity);
  return {price,fee,other,debt,proceeds,gain,equityReturn:profile.equity?gain/profile.equity:null};
 }

 return Object.freeze({validateRental,rentalYear,sale});
})();
