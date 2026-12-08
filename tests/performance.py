"""Reproducible Chromium benchmark. No live data or external services."""
import json
import os
import platform
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser import ROOT, PASSWORD, TestHandler, TestServer
from functools import partial


def engine(page, attach_size):
    return page.evaluate("""async attachSize => {
      const t=performance.now();
      const elapsed=()=>Math.round(performance.now()-t);
      const data=Array.from({length:10000},(_,i)=>({
        id:'b'+i,date:'2025-'+String(1+i%12).padStart(2,'0')+'-15',cents:1000+i%80,
        type:i%4?'out':'in',description:'Synthetische Buchung '+i,category:'Lastprobe',
        account:'Standardkonto',property:i%4?'p'+i%20:'',vehicleId:i%7?'':'v'+i%10
      }));
      const docs=Array.from({length:5000},(_,i)=>{
        const attachment=new Uint8Array(attachSize);
        for(let j=0;j<attachment.length;j++)attachment[j]=(j*31+i*17)%256;
        attachment[0]=i&255;attachment[1]=i>>8;
        return {id:'d'+i,name:'Testdokument '+i,filename:'synthetisch-'+i+'.bin',mime:'application/octet-stream',
          folder:'synthetisch',text:'Fiktiver Nachweis mit Suchkennung probe-'+i+' ende',
          invoice:{date:'2025-01-15',status:i<250?'open':'',amount:1000+i%80,
            vendor:'Synthetischer Aussteller',meta:{kind:'Rechnung'}},content:b64(attachment)};
      });
      const contracts=Array.from({length:100},(_,i)=>({id:'c'+i,name:'Testvertrag '+i,cents:1000,
        start:'2025-01-01',interval:1,end:'2030-01-01'}));
      const properties=Array.from({length:20},(_,i)=>({id:'p'+i,name:'Testobjekt '+i,cost:12000000,units:[],valuations:[]}));
      const vehicles=Array.from({length:10},(_,i)=>({id:'v'+i,name:'Testfahrzeug '+i,km:10000}));
      const next={...state(),data,docs,contracts,properties,vehicles};
      const constructed=elapsed();
      await persist(next);
      apply(next);
      const written=elapsed();
      render();extras();
      const rendered=elapsed();
      $('docSearch').value='probe-4999 ende';renderArchive();
      const cold=elapsed();
      for(let i=0;i<20;i++){$('docSearch').value='probe-'+(4900+i)+' ende';renderArchive()}
      const warm=elapsed();
      if($('docs').querySelectorAll('article').length!==1)throw Error('Suchergebnis nicht eindeutig');
      const blob=backupBlob(vaultEnvelope), exported=elapsed();
      const measured=await navigator.storage.estimate();
      const input=JSON.parse(await blob.text());
      const key=await derive('Testpasswort123',un64(input.salt));
      const restored=await openVault(input,key);
      const verified=elapsed();
      await persist(restored);
      const restoredAt=elapsed();
      if(restored.docs.length!==5000||restored.data.length!==10000||restored.docs.at(-1).content!==docs.at(-1).content)
        throw Error('Wiederherstellung unvollständig');
      window.metrics={construct_ms:constructed,initial_save_ms:written-constructed,initial_render_ms:rendered-written,
        cold_search_ms:cold-rendered,warm_search_avg_ms:(warm-cold)/20,backup_serialize_ms:exported-warm,
        backup_verify_ms:verified-exported,restore_save_ms:restoredAt-verified,backup_bytes:blob.size,
        origin_usage_bytes:measured.usage,attachment_bytes:attachSize};
      return window.metrics;
    }""", attach_size)


def main():
    server = TestServer(('127.0.0.1', 0), partial(TestHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
            page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            page.set_default_timeout(120000)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.locator('#password').fill(PASSWORD)
            page.locator('#confirmPass').fill(PASSWORD)
            page.locator('#unlockForm button').click()
            page.locator('#gate').wait_for(state='hidden')
            page.wait_for_function('!!navigator.serviceWorker.controller')
            metrics = engine(page, int(os.getenv('ATTACHMENT_BYTES', '2048')))
            cdp = page.context.new_cdp_session(page)
            metrics['renderer_heap_used_bytes'] = int(cdp.send('Runtime.getHeapUsage')['usedSize'])
            started = time.monotonic()
            page.reload()
            page.locator('#password').fill(PASSWORD)
            page.locator('#unlockForm button').click()
            page.locator('#gate').wait_for(state='hidden')
            metrics['reload_and_unlock_ms'] = round((time.monotonic() - started) * 1000)
            assert page.evaluate('[data.length, docs.length, contracts.length, properties.length, vehicles.length]') == [10000,5000,100,20,10]
            print(json.dumps({'chromium': browser.version, 'platform': platform.platform(), **metrics}, indent=2))
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
