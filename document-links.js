'use strict';

globalThis.FinanceHubDocumentLinks=(()=>{
 const words=value=>String(value??'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
  .replace(/ß/g,'ss').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const reference=value=>words(value).replace(/ /g,'');
 const textKey=value=>words(value);

 function proposals(text,interpretation,{properties=[],vehicles=[],contracts=[]}={}){
  const block=' '+words(text)+' ';
  const refs=new Set([interpretation?.meta?.reference,interpretation?.meta?.contractRef]
   .map(reference).filter(x=>x.length>=5));
  const plate=reference(interpretation?.meta?.plate);
  const knownContracts=contracts.filter(c=>refs.has(reference(c.ref)));
  const knownVehicles=vehicles.filter(v=>plate.length>=4&&plate===reference(v.plate));
  const knownProperties=properties.filter(p=>{
   const name=words(p.name);
   return name.length>=6&&name.includes(' ')&&block.includes(' '+name+' ');
  });
  const result={},ambiguous=[];
  function link(key,items){
   const unique=[...new Map(items.map(item=>[item.id,item])).values()];
   if(unique.length===1)result[key]=unique[0];
   else if(unique.length>1)ambiguous.push(key);
  }
  link('contract',knownContracts);
  if(result.contract){
   const contract=result.contract;
   knownProperties.push(...properties.filter(p=>p.id===contract.property));
   knownVehicles.push(...vehicles.filter(v=>v.id===contract.vehicle));
  }
  link('property',knownProperties);
  link('vehicle',knownVehicles);
  return {result,ambiguous};
 }

 function duplicates(candidate,records){
  const invoice=candidate.invoice||{},kind=invoice.meta?.kind||'';
  const vendor=reference(invoice.vendor),id=reference(invoice.number),content=textKey(candidate.text);
  const suffices=content.length>=100&&(content.match(/\S+/g)||[]).length>=16;
  const matches=[];
  for(const record of records){
   if(record.id&&record.id===candidate.id)continue;
   const prior=record.invoice||{},priorKind=prior.meta?.kind||'';
   let reason;
   if(candidate.hash&&record.hash===candidate.hash)reason='identische Datei';
   else if(kind===priorKind&&['Rechnung','Kassenbon','Gutschrift / Erstattung'].includes(kind)&&
      vendor.length>=4&&id.length>=4&&vendor===reference(prior.vendor)&&id===reference(prior.number))
    reason='übereinstimmender Aussteller und Belegnummer';
   else if(suffices&&kind===priorKind&&textKey(record.text)===content)
    reason='übereinstimmender Volltext';
   else if(kind===priorKind&&['Rechnung','Kassenbon'].includes(kind)&&vendor.length>=6&&
      vendor===reference(prior.vendor)&&invoice.date&&invoice.date===prior.date&&
      Number.isSafeInteger(invoice.amount)&&invoice.amount>0&&invoice.amount===prior.amount&&
      (!id||!prior.number)&&content.length>=50&&textKey(record.text).slice(0,50)===content.slice(0,50))
    reason='ähnliche Vorlage, Datum und Betrag';
   if(reason)matches.push({id:record.id,name:record.name||'Unbenannter Beleg',reason});
  }
  return matches;
 }

 function pageVariants(texts,alternatives,limit=3){
  const primary=texts.join('\n\n'),variants=new Set();
  for(let pass=0;pass<limit;pass++){
   const variant=texts.map((text,index)=>alternatives[index]?.[pass]||text).join('\n\n');
   if(variant!==primary)variants.add(variant);
  }
  return [...variants];
 }
 return Object.freeze({proposals,duplicates,pageVariants});
})();
