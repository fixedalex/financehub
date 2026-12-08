'use strict';

const VAULT_VERSION=3;
let lockPending=false,unlocking=false;
function finishWrite(){busy=false;if(lockPending)setTimeout(lock,0)}
const vaultAAD=(version,name)=>enc.encode(version===3?'FinanceHub/v3/'+name:name);

async function encryptPart(version,key,name,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:vaultAAD(version,name)},
  key,enc.encode(JSON.stringify(value)));
 return {iv:b64(iv),cipher:b64(new Uint8Array(cipher))};
}

async function seal(v,k,s,previous=null){
 const sections={...v,docs:(v.docs||[]).map(({content,...d})=>d)};
 const parts=Object.create(null), encodedSalt=b64(s);
 const reusable=previous?.version===VAULT_VERSION&&previous.salt===encodedSalt?previous.parts:null;
 for(const [name,value] of Object.entries(sections))parts[name]=await encryptPart(VAULT_VERSION,k,name,value);
 for(const d of v.docs||[]){
  const name='file:'+d.id;
  if(typeof d.content==='string')parts[name]=await encryptPart(VAULT_VERSION,k,name,d.content);
  else if(reusable?.[name]?.iv)parts[name]=reusable[name];
  else throw Error('Dokumentanhang fehlt');
 }
 const manifest=Object.keys(parts).sort().map(name=>[name,parts[name].iv]);
 parts.__integrity=await encryptPart(VAULT_VERSION,k,'__integrity',manifest);
 return {version:VAULT_VERSION,integrity:2,salt:encodedSalt,parts};
}
function backupBlob(envelope){
 const {parts,...header}=envelope;
 if(!parts)return new Blob([JSON.stringify(envelope)],{type:'application/json'});
 const chunks=[JSON.stringify(header).slice(0,-1),',"parts":{'];
 let separator='';
 for(const [name,part] of Object.entries(parts)){
  if(typeof part.cipher!=='string')throw Error('Sicherung ohne Anhang ist unvollständig');
  chunks.push(separator,JSON.stringify(name),':',JSON.stringify(part));
  separator=',';
 }
 chunks.push('}}');
 return new Blob(chunks,{type:'application/json'});
}
function validateVault(v,allowDeferred=false){
 if(!v||!['data','accounts','rules','docs'].every(name=>Array.isArray(v[name])))throw Error('Ungültiger Tresor');
 for(const name of ['holdings','budgets','details','history','vehicles','contracts','properties','credits','categoryRules']){
  if(v[name]!=null&&!Array.isArray(v[name]))throw Error('Ungültiger Tresorbereich: '+name);
 }
 if(v.data.some(b=>!b||typeof b.id!=='string'||!FinanceHubCore.isoDate(b.date)||
    !Number.isSafeInteger(b.cents)||b.cents<=0||!['in','out'].includes(b.type)||
    typeof b.description!=='string')||new Set(v.data.map(b=>b.id)).size!==v.data.length)
  throw Error('Ungültige oder doppelte Buchungen');
 if(!v.accounts.length||v.accounts.some(a=>typeof a!=='string'||!a.trim()))
  throw Error('Ungültige Konten');
 if(v.rules.some(r=>!r||typeof r.id!=='string'||!FinanceHubCore.isoDate(r.start)||
    ![1,3,12].includes(r.interval)||!Number.isSafeInteger(r.cents)||r.cents<=0||
    !Number.isSafeInteger(r.cursor)||r.cursor<0||!['in','out'].includes(r.type)))
  throw Error('Ungültige Buchungsregeln');
 if(v.docs.some(d=>!d||typeof d.id!=='string'||(typeof d.content!=='string'&&!(allowDeferred&&d.content===undefined)))||
    new Set(v.docs.map(d=>d.id)).size!==v.docs.length)throw Error('Ungültige Dokumente');
 FinanceHubLedger.validatePaymentRecords(v.docs,v.data);
 validateFinance31(v.finance31);
 return v;
}
function decodePart(envelope,key,name,part){
 if(!part||typeof part.cipher!=='string'||typeof part.iv!=='string')throw Error('Tresorbestandteil fehlt');
 return crypto.subtle.decrypt({name:'AES-GCM',iv:un64(part.iv),additionalData:vaultAAD(envelope.version,name)},
  key,un64(part.cipher)).then(bytes=>JSON.parse(dec.decode(bytes)));
}
async function openVault(v,k,{deferAttachments=false,onAttachment}={}){
 if(v.version===1){
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv)},k,un64(v.cipher));
  const old=validateVault(JSON.parse(dec.decode(plain)));
  if(onAttachment){
   for(const doc of old.docs){await onAttachment('file:'+doc.id,doc.content);delete doc.content}
  }
  return old;
 }
 if(![2,VAULT_VERSION].includes(v.version)||!v.parts||Array.isArray(v.parts))throw Error('Unbekanntes Sicherungsformat');
 const lazy=deferAttachments&&v.version===VAULT_VERSION;
 const out=Object.create(null),authenticated=Object.create(null);
 const names=Object.keys(v.parts).filter(name=>name!=='__integrity').sort();
 if(Object.hasOwn(v.parts,'__integrity')){
  const manifest=await decodePart(v,k,'__integrity',v.parts.__integrity);
  const usesPairs=Array.isArray(manifest)&&manifest.length>0&&Array.isArray(manifest[0]);
  if(usesPairs){
   if(manifest.length!==names.length)throw Error('Tresor unvollständig oder verändert');
   for(const [index,name] of names.entries()){
    const pair=manifest[index],part=v.parts[name],deferred=lazy&&name.startsWith('file:')&&part?.cipher===undefined;
    if(!Array.isArray(pair)||pair[0]!==name||typeof pair[1]!=='string'||un64(pair[1]).length!==12||
       (!deferred&&pair[1]!==part?.iv)||(deferred&&part.iv!==undefined&&part.iv!==pair[1])){
     throw Error('Tresor unvollständig oder verändert');
    }
    if(deferred)authenticated[name]={iv:pair[1]};
   }
  }else if(v.integrity===2||v.version===VAULT_VERSION||JSON.stringify(manifest)!==JSON.stringify(names)){
   throw Error('Tresor unvollständig oder verändert');
  }
 }else if(v.integrity!=null||v.version===VAULT_VERSION)throw Error('Integritätsverzeichnis fehlt');
 for(const name of names){
  if((lazy||onAttachment)&&name.startsWith('file:'))continue;
  out[name]=await decodePart(v,k,name,v.parts[name]);
 }
 if(!Array.isArray(out.docs))throw Error('Dokumentverzeichnis fehlt');
 const referenced=new Set();
 for(const d of out.docs){
  const name='file:'+d?.id;
  if(!Object.hasOwn(v.parts,name))throw Error('Datei fehlt');
  if(onAttachment){
   const content=await decodePart(v,k,name,v.parts[name]);
   if(typeof content!=='string')throw Error('Ungültiger Dokumentanhang');
   await onAttachment(name,content,v.parts[name]);
   delete d.content;
  }else if(!lazy){d.content=out[name];delete out[name]}
  else delete d.content;
  referenced.add(name);
 }
 if(names.some(name=>name.startsWith('file:')&&!referenced.has(name)))throw Error('Dokumentzuordnung unvollständig');
 validateVault(out,lazy||!!onAttachment);
 Object.assign(v.parts,authenticated);
 return out;
}
function metadataOnly(envelope){
 const parts=Object.fromEntries(Object.entries(envelope.parts).map(([name,value])=>
  [name,name.startsWith('file:')?{iv:value.iv}:value]));
 return {...envelope,parts};
}
async function readAttachment(id){
 if(!secret)throw Error('Tresor gesperrt');
 const activeKey=secret,snapshot=vaultEnvelope,header=storedHeader,name='file:'+id;
 const expected=snapshot.parts[name]?.iv;
 if(!expected)throw Error('Dokumentanhang fehlt');
 const part=await readStoredPart(name,header);
 if(part?.iv!==expected)throw Error('Dokumentanhang fehlt oder wurde verändert');
 const content=await decodePart(snapshot,activeKey,name,part);
 if(secret!==activeKey||storedHeader!==header)throw Error('Tresor wurde während des Zugriffs geändert');
 if(typeof content!=='string')throw Error('Ungültiger Dokumentanhang');
 return content;
}
async function downloadAttachment(doc){
 try{download(new Blob([un64(await readAttachment(doc.id))],{type:doc.mime}),doc.filename)}
 catch(error){alert('Dokument konnte nicht geöffnet werden: '+error.message)}
}
async function restoreVault(file,password,confirmReplace){
 if(!secret||busy)throw Error('Tresor gesperrt oder beschäftigt');
 busy=true;
 try{
  const input=JSON.parse(await file.text());
  const sourceKey=await derive(password,un64(input.salt));
  const targetSalt=b64(salt),parts=Object.create(null);
  const sameSalt=input.version===VAULT_VERSION&&input.salt===targetSalt;
  // A reused ciphertext must be verifiable with the destination key, even when salts match.
  let sameKey=false;
  if(sameSalt){
   try{await decodePart(input,secret,'__integrity',input.parts.__integrity);sameKey=true}catch{}
  }
  const state=await openVault(input,sourceKey,{onAttachment:async(name,content,part)=>{
   parts[name]=sameKey?part:await encryptPart(VAULT_VERSION,secret,name,content);
   if(!sameKey&&input.parts)input.parts[name]=null;
  }});
  if(lockPending||!confirmReplace(state))return null;
  const restored={...state,...reconcile(state.data,state.docs)};
  const next=await seal(validateVault(restored,true),secret,salt,{version:VAULT_VERSION,salt:targetSalt,parts});
  await writeVault(next,vaultEnvelope,sameKey);
  vaultEnvelope=metadataOnly(next);
  return restored;
 }finally{finishWrite()}
}

async function* verifiedBackupChunks(){
 if(!secret)throw Error('Tresor gesperrt');
 const header=storedHeader,key=secret,vault=vaultEnvelope;
 if(!header||!vault)throw Error('Kein Tresor verfügbar');
 const names=Object.keys(vault.parts);
 const metadata=names.filter(name=>!name.startsWith('file:'));
 const attachments=names.filter(name=>name.startsWith('file:'));
 const parts=await readStoredParts(metadata,header);
 for(const name of attachments)parts[name]={iv:vault.parts[name].iv};
 await openVault({...vault,parts},key,{deferAttachments:true});
 yield JSON.stringify({version:vault.version,integrity:vault.integrity,salt:vault.salt}).slice(0,-1)+',"parts":{';
 let separator='';
 for(let i=0;i<names.length;i+=4){
  if(lockPending||secret!==key||storedHeader!==header)throw Error('Sicherung abgebrochen');
  const batch=names.slice(i,i+4);
  const loaded=await readStoredParts(batch.filter(name=>name.startsWith('file:')),header);
  for(const name of batch){
   const part=loaded[name]||parts[name];
   if(name.startsWith('file:')){
    if(part?.iv!==parts[name].iv||typeof await decodePart(vault,key,name,part)!=='string')
     throw Error('Dokumentanhang fehlt oder wurde verändert');
   }
   yield separator+JSON.stringify(name)+':'+JSON.stringify(part);
   separator=',';
  }
 }
 if(lockPending||secret!==key||storedHeader!==header)throw Error('Sicherung abgebrochen');
 yield '}}';
}
async function exportVault(){
 if(!secret||busy)return;
 busy=true;
 try{
  const chunks=[];
  for await(const piece of verifiedBackupChunks())chunks.push(piece);
  if(!lockPending)download(new Blob(chunks,{type:'application/json'}),'financehub-tresor.json');
 }catch(error){if(!lockPending)alert('Sicherung fehlgeschlagen: '+error.message)}
 finally{finishWrite()}
}
async function exportVaultToFile(){
 if(!secret||busy||typeof window.showSaveFilePicker!=='function')return;
 busy=true;
 let writer;
 try{
  const file=await window.showSaveFilePicker({suggestedName:'financehub-tresor.json',
   types:[{description:'Verschlüsselte FinanceHub-Sicherung',accept:{'application/json':['.json']}}]});
  writer=await file.createWritable();
  for await(const piece of verifiedBackupChunks())await writer.write(piece);
  await writer.close();
  writer=null;
  if(!lockPending)$('backupStreamStatus').textContent='Sicherung vollständig geschrieben und geprüft.';
 }catch(error){
  if(writer)try{await writer.abort()}catch{}
  if(error.name!=='AbortError'&&!lockPending)$('backupStreamStatus').textContent='Sicherung fehlgeschlagen: '+error.message;
 }finally{finishWrite()}
}
async function persist(v){
 if(!secret||busy)throw Error('Tresor gesperrt oder beschäftigt');
 busy=true;
 try{
  const next=await seal(validateVault(v,true),secret,salt,vaultEnvelope);
  await writeVault(next,vaultEnvelope);
  vaultEnvelope=metadataOnly(next);
  for(const d of v.docs)delete d.content;
  legacyPending=false;
 }finally{finishWrite()}
}
const CURRENT_DB='financehub-secure-v31';
const LEGACY_DATABASES=['financehub-secure-v3','financehub-secure-v04'];
let legacyPending=false;
function dbOpen(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(CURRENT_DB,1);
  req.onupgradeneeded=()=>{
   req.result.createObjectStore('vault');
   req.result.createObjectStore('parts');
  };
  req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result)};
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(Error('Andere FinanceHub-Fenster schließen'));
 });
}
async function readLegacyDatabase(name){
 const legacy=await new Promise((resolve,reject)=>{
  const req=indexedDB.open(name);
  let missing=false;
  req.onupgradeneeded=()=>{missing=true;req.transaction.abort()};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>missing?resolve(null):reject(req.error);
  req.onblocked=()=>reject(Error('Andere FinanceHub-Fenster schließen'));
 });
 if(!legacy)return null;
 try{return await readVault({full:true,database:legacy})}
 finally{legacy.close()}
}
async function legacyVault(){
 for(const name of LEGACY_DATABASES){
  const existing=await readLegacyDatabase(name);
  if(existing)return existing;
 }
 return null;
}
async function initializeVault(){
 db=await dbOpen();
 const current=await readVault();
 if(current)return current;
 const old=await legacyVault();
 if(old){legacyPending=true;return old}
 const fallback=localStorage.getItem(vk);
 if(fallback===null)return null;
 const parsed=JSON.parse(fallback);
 if(!parsed)throw Error('Ungültiger Altbestand');
 legacyPending=true;
 return parsed;
}
let storedHeader;
function readVault({full=false,expected,database=db}={}){
 return new Promise((resolve,reject)=>{
  const hasParts=database.objectStoreNames.contains('parts');
  const tx=database.transaction(hasParts?['vault','parts']:['vault']),partsStore=hasParts?tx.objectStore('parts'):null;
  const request=tx.objectStore('vault').get('main'),parts=Object.create(null);
  let header,problem;
  request.onsuccess=()=>{
   header=request.result;
   if(expected!==undefined&&JSON.stringify(header)!==JSON.stringify(expected)){
    problem=Error('Tresor wurde in einem anderen Tab geändert. Seite neu laden.');
    return;
   }
   if(header===undefined){
    if(!partsStore)return;
    const count=partsStore.count();
    count.onsuccess=()=>{if(count.result)problem=Error('Tresorverzeichnis fehlt')};
    return;
   }
   if(typeof header==='string')return;
   if(!partsStore||header?.storage!==3||!Array.isArray(header.names)||
      header.names.some(name=>typeof name!=='string')||new Set(header.names).size!==header.names.length){
    problem=Error('Ungültiges Tresorverzeichnis');
    return;
   }
   if(!full&&header.version===VAULT_VERSION){
    const keys=partsStore.getAllKeys();
    keys.onsuccess=()=>{
     const found=new Set(keys.result);
     if(header.names.some(name=>!found.has(name)))problem=Error('Tresorbestandteil fehlt');
    };
   }
   for(const name of header.names){
    if(!full&&header.version===VAULT_VERSION&&name.startsWith('file:')){parts[name]={};continue}
    const part=partsStore.get(name);
    part.onsuccess=()=>{
     if(part.result===undefined)problem=Error('Tresorbestandteil fehlt');
     else parts[name]=part.result;
    };
   }
  };
  tx.oncomplete=()=>{
   try{
    if(problem)throw problem;
    const envelope=header===undefined?null:typeof header==='string'?JSON.parse(header):
      {version:header.version,integrity:header.integrity,salt:header.salt,parts};
    if(header!==undefined&&!envelope)throw Error('Ungültiger Tresor');
    if(!full)storedHeader=header;
    resolve(envelope);
   }catch(error){reject(error)}
  };
  tx.onabort=()=>reject(tx.error);
 });
}
function readStoredParts(names,expected){
 if(!names.length)return Promise.resolve(Object.create(null));
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['vault','parts']),request=tx.objectStore('vault').get('main');
  const store=tx.objectStore('parts'),result=Object.create(null);
  for(const name of names){
   const part=store.get(name);
   part.onsuccess=()=>{result[name]=part.result};
  }
  tx.oncomplete=()=>{
   if(JSON.stringify(request.result)!==JSON.stringify(expected))
    reject(Error('Tresor wurde in einem anderen Tab geändert. Seite neu laden.'));
   else resolve(result);
  };
  tx.onabort=()=>reject(tx.error);
 });
}
function readStoredPart(name,expected){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['vault','parts']),request=tx.objectStore('vault').get('main');
  const part=tx.objectStore('parts').get(name);
  tx.oncomplete=()=>{
   if(JSON.stringify(request.result)!==JSON.stringify(expected))
    reject(Error('Tresor wurde in einem anderen Tab geändert. Seite neu laden.'));
   else resolve(part.result);
  };
  tx.onabort=()=>reject(tx.error);
 });
}
function writeVault(next,previous=null,compareRetained=false){
 const {parts,version,integrity,salt}=next;
 const nextHeader={storage:3,version,integrity,salt,names:Object.keys(parts),revision:crypto.randomUUID()};
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['vault','parts'],'readwrite');
  const vault=tx.objectStore('vault'),store=tx.objectStore('parts'),request=vault.get('main');
  let conflict;
  request.onsuccess=()=>{
   const old=request.result;
   if(JSON.stringify(old)!==JSON.stringify(storedHeader)){
    conflict=Error('Tresor wurde in einem anderen Tab geändert. Seite neu laden.');
    tx.abort();
    return;
   }
   for(const name of old?.storage===3?old.names:[]){
    if(!Object.hasOwn(parts,name))store.delete(name);
   }
   const comparable=[];
   for(const [name,value] of Object.entries(parts)){
    if(typeof value.cipher==='string'){
     if(compareRetained&&name.startsWith('file:')&&value.iv===previous?.parts?.[name]?.iv)
      comparable.push([name,value]);
     else store.put(value,name);
    }else if(previous?.parts?.[name]!==value){
     conflict=Error('Dokumentanhang fehlt');
     tx.abort();
     return;
    }
   }
   const inherited=Object.entries(parts).filter(([,value])=>value.cipher===undefined).map(([name])=>name);
   if(inherited.length){
    const keys=store.getAllKeys();
    keys.onsuccess=()=>{
     const found=new Set(keys.result);
     if(inherited.some(name=>!found.has(name))){
      conflict=Error('Dokumentanhang fehlt');
      tx.abort();
     }
    };
   }
   // Reuse only byte-identical ciphertext. Comparing the IV alone would retain a damaged local copy.
   function compareAttachment(index){
    const entry=comparable[index];
    if(!entry)return;
    const [name,expected]=entry;
    const current=store.get(name);
    current.onsuccess=()=>{
     if(current.result?.iv!==expected.iv||current.result?.cipher!==expected.cipher)store.put(expected,name);
     compareAttachment(index+1);
    };
   }
   compareAttachment(0);
   vault.put(nextHeader,'main');
  };
  tx.oncomplete=()=>{storedHeader=nextHeader;resolve()};
  tx.onabort=()=>reject(conflict||tx.error||Error('Speichern abgebrochen'));
 });
}
function vaultNeedsMigration(envelope){
 return legacyPending||storedHeader?.storage!==3||envelope.version!==VAULT_VERSION;
}
