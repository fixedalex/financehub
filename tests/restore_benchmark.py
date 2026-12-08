"""Measure restoration of the same sizable, synthetic archive in RC3 and V3.0."""
import argparse
import functools
import json
import os
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser import PASSWORD, ROOT, TestHandler, TestServer

ARCHIVE_PASSWORD='ArchiveSynthetic2468'


class RunningApp:
    def __init__(self,browser,root):
        self.server=TestServer(('127.0.0.1',0),functools.partial(TestHandler,directory=str(root)))
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
        self.ctx=browser.new_context(service_workers='block')
        self.page=self.ctx.new_page()
        self.page.set_default_timeout(120000)
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/')

    def initialize(self,password):
        self.page.locator('#password').fill(password)
        self.page.locator('#confirmPass').fill(password)
        self.page.locator('#unlockForm button').click()
        self.page.locator('#gate').wait_for(state='hidden')

    def close(self):
        self.ctx.close()
        self.server.shutdown()
        self.server.server_close()


def make_backup(app,destination,count):
    p=app.page
    p.evaluate("""async count=>{
     const buffer=new Uint8Array(384*1024);
     for(let i=0;i<buffer.length;i++)buffer[i]=i%251;
     const docs=Array.from({length:count},(_,i)=>{
      buffer[0]=i&255;
      const content=b64(buffer.subarray(0,i%9===0?buffer.length:256*1024+(i%7)*4096));
      return {id:'backup-'+i,name:'Synthetischer Anhang '+i,text:'Testarchiv',filename:'f-'+i+'.bin',
       mime:'application/octet-stream',content};
     });
     const next={...state(),docs};await persist(next);apply(next);
    }""",count)
    p.locator('#settingsBtn').click()
    with p.expect_download(timeout=120000) as download:
        p.locator('#export').click()
    download.value.save_as(destination)


def measure(app,backup,count):
    p=app.page
    p.evaluate("""()=>{
     window.restoreHeap={base:performance.memory.usedJSHeapSize,peak:performance.memory.usedJSHeapSize};
     window.restoreTimer=setInterval(()=>restoreHeap.peak=Math.max(restoreHeap.peak,performance.memory.usedJSHeapSize),25);
    }""")
    p.locator('#settingsBtn').click()
    p.on('dialog',lambda dialog:dialog.accept(ARCHIVE_PASSWORD) if dialog.type=='prompt' else dialog.accept())
    previous=p.evaluate('storedHeader.revision')
    started=time.monotonic()
    p.locator('#import').set_input_files(backup)
    p.wait_for_function('([count,previous])=>!busy && storedHeader.revision!==previous && docs.length===count',
                        arg=[count,previous],timeout=120000)
    duration=round((time.monotonic()-started)*1000)
    memory=p.evaluate("""()=>{clearInterval(restoreTimer);return restoreHeap}""")
    attachment=p.evaluate("""async()=>typeof readAttachment==='function'?await readAttachment(docs[0].id):docs[0].content""")
    assert attachment.startswith('AAECAwQF')
    return {'restore_ms':duration,'heap_start_bytes':memory['base'],'sampled_js_heap_peak_bytes':memory['peak']}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline',type=Path,required=True)
    parser.add_argument('--documents',type=int,default=144)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--enable-precise-memory-info'])
        source=RunningApp(browser,ROOT)
        backup=Path(temp)/'synthetic.json'
        try:
            source.initialize(ARCHIVE_PASSWORD)
            make_backup(source,backup,args.documents)
            same_key=measure(source,backup,args.documents)
            print(json.dumps({'version':'V3.0, same key','documents':args.documents,
                              'backup_bytes':backup.stat().st_size,**same_key}),flush=True)
        finally:
            source.close()
        for version,root in [('RC3',args.baseline),('V3.0',ROOT)]:
            app=RunningApp(browser,root)
            try:
                app.initialize(PASSWORD)
                result=measure(app,backup,args.documents)
                print(json.dumps({'version':version,'documents':args.documents,'backup_bytes':backup.stat().st_size,**result}),flush=True)
            finally:
                app.close()
        browser.close()


if __name__=='__main__':
    main()
