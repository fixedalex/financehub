"""Compare two FinanceHub versions with exactly the same synthetic PDFs and photos."""
import argparse
import functools
import json
import os
import platform
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser import ROOT, PASSWORD, TestHandler, TestServer

FIXTURE = """async ({count,orders}) => {
 const data=Array.from({length:orders},(_,i)=>({
  id:'b'+i,date:'2025-'+String(1+i%12).padStart(2,'0')+'-15',cents:1000+i%80,
  type:i%4?'out':'in',description:'Synthetische Buchung '+i,category:'Lastprobe',
  account:'Standardkonto',property:i%4?'p'+i%20:'',vehicleId:i%7?'':'v'+i%10
 }));
 function image(width,height,i) {
  const c=document.createElement('canvas');c.width=width;c.height=height;
  const ctx=c.getContext('2d'),frame=ctx.createImageData(width,height);
  let seed=12345678+i;
  for(let j=0;j<frame.data.length;j+=4){
   seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
   const shade=180+(seed>>>0)%76;
   frame.data[j]=shade;frame.data[j+1]=shade;frame.data[j+2]=shade;frame.data[j+3]=255;
  }
  ctx.putImageData(frame,0,0);
  ctx.font='20px sans-serif';ctx.fillText('Synthetische Rechnung '+i,12,35);
  ctx.fillText('Gesamtbetrag 12,34 EUR',12,62);
  return c;
 }
 async function make(i,width,height,format){
  const c=image(width,height,i);
  if(format==='pdf'){
   const blob=jpegPDF([c]);return {mime:'application/pdf',size:blob.size,content:b64(new Uint8Array(await blob.arrayBuffer())),ext:'pdf'};
  }
  const mime='image/'+format,content=c.toDataURL(mime,.8).split(',')[1];
  return {mime,size:un64(content).length,content,ext:format==='jpeg'?'jpg':format};
 }
 const files=await Promise.all([
  make(0,160,100,'pdf'),make(1,430,330,'jpeg'),make(2,740,480,'jpeg'),make(3,1050,720,'pdf'),
  make(4,1100,780,'png'),make(5,1650,1200,'jpeg')
 ]);
 const sizes=new Map();
 const docs=Array.from({length:count},(_,i)=>{
  const bucket=i%1000;
  const sample=files[bucket<800?0:bucket<925?1:bucket<985?2:bucket<995?3:bucket<998?4:5];
  sizes.set(sample.size,(sizes.get(sample.size)||0)+1);
  return {id:'d'+i,name:'Testdokument '+i,filename:'synthetisch-'+i+'.'+sample.ext,mime:sample.mime,
   folder:'synthetisch',text:'Fiktiver Nachweis mit Suchkennung probe-'+i+' ende',
   invoice:{date:'2025-01-15',status:i<250?'open':'',amount:1000+i%80,
    vendor:'Synthetischer Aussteller',meta:{kind:'Rechnung'}},content:sample.content};
 });
 const contracts=Array.from({length:100},(_,i)=>({id:'c'+i,name:'Testvertrag '+i,cents:1000,start:'2025-01-01',interval:1,end:'2030-01-01'}));
 const properties=Array.from({length:20},(_,i)=>({id:'p'+i,name:'Testobjekt '+i,cost:12000000,units:[],valuations:[]}));
 const vehicles=Array.from({length:10},(_,i)=>({id:'v'+i,name:'Testfahrzeug '+i,km:10000}));
 const next={...state(),data,docs,contracts,properties,vehicles};
 const t=performance.now();
 window.benchmarkReference=docs.at(-1).content;
 await persist(next);
 apply(next);
 const written=performance.now();
 render();extras();
 return {seed_write_ms:written-t,render_ms:performance.now()-written,document_sizes:Object.fromEntries(sizes),
  file_bytes:[...sizes].reduce((sum,[size,amount])=>sum+size*amount,0)};
}"""


def measure(browser, root, count, orders, reload_runs):
    server = TestServer(('127.0.0.1', 0), functools.partial(TestHandler, directory=str(root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block')
    try:
        page = ctx.new_page()
        page.set_default_timeout(120000)
        page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.locator('#password').fill(PASSWORD)
        page.locator('#confirmPass').fill(PASSWORD)
        page.locator('#unlockForm button').click()
        page.locator('#gate').wait_for(state='hidden')
        print(f'{root.name}: Daten erzeugen und speichern', file=sys.stderr, flush=True)
        result = page.evaluate(FIXTURE, {'count': count, 'orders': orders})
        reference = page.evaluate('benchmarkReference.slice(0,128)')
        loads = []
        for index in range(reload_runs):
            print(f'{root.name}: Entsperrprobe {index + 1}', file=sys.stderr, flush=True)
            start = time.monotonic()
            page.reload()
            page.locator('#password').fill(PASSWORD)
            page.locator('#unlockForm button').click()
            page.locator('#gate').wait_for(state='hidden')
            loads.append(round((time.monotonic() - start) * 1000))
        result['reload_unlock_ms'] = loads
        assert page.evaluate('[docs.length,data.length]') == [count, orders]
        cdp = ctx.new_cdp_session(page)
        cdp.send('HeapProfiler.collectGarbage')
        result['heap_after_unlock_bytes'] = int(cdp.send('Runtime.getHeapUsage')['usedSize'])
        print(f'{root.name}: Suche, Anhang, Sicherung und Rücksicherung', file=sys.stderr, flush=True)
        result.update(page.evaluate("""async ({count,reference})=>{
         const id='d'+(count-1),t=performance.now();
         const content=typeof readAttachment==='function'?await readAttachment(id):docs.at(-1).content;
         if(content.slice(0,128)!==reference)throw Error('Anhang stimmt nicht');
         const opened=performance.now();
         $('docSearch').value='probe-'+(count-1)+' ende';renderArchive();
         if($('docs').querySelectorAll('article').length!==1)throw Error('Suche liefert falsches Ergebnis');
         const searched=performance.now();
         const next={...state(),data:[...data,{id:'benchmark-new',date:today(),type:'out',cents:123,
          description:'Messbuchung',category:'Lastprobe',account:'Standardkonto'}]};
         await persist(next);apply(next);
         const written=performance.now();
         let blob;
         if(typeof verifiedBackupChunks==='function'){
          const chunks=[];
          for await(const piece of verifiedBackupChunks())chunks.push(piece);
          blob=new Blob(chunks,{type:'application/json'});
         }else{
          const envelope=typeof readAttachment==='function'?await readVault({full:true,expected:storedHeader}):vaultEnvelope;
          await openVault(envelope,secret,{onAttachment:()=>{}});
          blob=backupBlob(envelope);
         }
         const backup=performance.now();
         const input=JSON.parse(await blob.text());
         const verifiedState=await openVault(input,await derive('Testpasswort123',un64(input.salt)),{onAttachment:()=>{}});
         if(verifiedState.docs.length!==count)throw Error('Sicherung stimmt nicht');
         const verified=performance.now();
         let restore;
         const before=storedHeader.revision;
         try{
          const restored=await restoreVault(blob,'Testpasswort123',()=>true);
          restore={restore_ms:performance.now()-verified};
          apply(restored);
         }catch(error){
          if(error.name!=='QuotaExceededError'||storedHeader.revision!==before)throw error;
          restore={restore_error:error.name,restore_failed_after_ms:performance.now()-verified};
         }
         const restoredFile=await readAttachment(id);
         if(docs.length!==count||restoredFile.slice(0,128)!==reference)throw Error('Archiv nach Rücksicherung beschädigt');
         return {open_attachment_ms:opened-t,search_ms:searched-opened,save_booking_ms:written-searched,
          build_backup_ms:backup-written,verify_backup_ms:verified-backup,...restore,
          backup_bytes:blob.size,origin_usage_bytes:(await navigator.storage.estimate()).usage};
        }""", {'count': count, 'reference': reference}))
        return result
    finally:
        ctx.close()
        server.shutdown()
        server.server_close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', type=Path)
    parser.add_argument('--candidate', type=Path, default=ROOT)
    parser.add_argument('--baseline-label', default='V3.0')
    parser.add_argument('--candidate-label', default='V3.1 RC1')
    parser.add_argument('--documents', type=int, default=5000)
    parser.add_argument('--bookings', type=int, default=10000)
    parser.add_argument('--reload-runs', type=int, default=3)
    args = parser.parse_args()
    roots = [(args.baseline_label, args.baseline.resolve())] if args.baseline else []
    roots.append((args.candidate_label, args.candidate.resolve()))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        for label, root in roots:
            info = measure(browser, root, args.documents, args.bookings, args.reload_runs)
            print(json.dumps({'version': label, 'chromium': browser.version, 'platform': platform.platform(), **info}), flush=True)
        browser.close()


if __name__ == '__main__':
    main()
