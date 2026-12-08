"""Upgrade, rollback and encrypted backups with archived production versions."""
import base64
import io
import os
import shutil
import socket
import subprocess
import tarfile
import tempfile
import threading
import time
import unittest
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import Error, expect, sync_playwright
from browser import ROOT, PASSWORD, TestHandler, TestServer, text_pdf

V230='fd0177f8dcf52037ab9fac3f36b13fea6712ae4b'
V300='8f007b996c52ccb855bb79415e69591e6168f385'
ATTACHMENT=text_pdf()
PRODUCTION_PREFIX='/financehub/'


class VersionedHandler(TestHandler):
    def translate_path(self,path):
        clean=unquote(urlsplit(path).path)
        relative=clean.removeprefix(PRODUCTION_PREFIX) if clean.startswith(PRODUCTION_PREFIX) else 'missing'
        base=Path(self.server.current_root)
        result=base.joinpath(*(part for part in relative.split('/') if part and part not in ('.','..')))
        return str(result)

    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()

    def do_GET(self):
        if self.server.unreachable:
            self.close_connection=True
            try:
                self.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            return
        if self.server.missing and urlsplit(self.path).path==PRODUCTION_PREFIX+self.server.missing:
            self.send_error(404)
            return
        try:
            super().do_GET()
        except (BrokenPipeError,ConnectionResetError):
            pass


class UpgradeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.old=Path(cls.temp.name)/'v230'
        cls.v30=Path(cls.temp.name)/'v300'
        for target,commit in ((cls.old,V230),(cls.v30,V300)):
            target.mkdir()
            archive=subprocess.check_output(['git','archive',commit],cwd=ROOT)
            with tarfile.open(fileobj=io.BytesIO(archive)) as files:
                files.extractall(target,filter='data')
        cls.server=TestServer(('127.0.0.1',0),VersionedHandler)
        cls.server.current_root=ROOT
        cls.server.missing=''
        cls.server.unreachable=False
        cls.url=f'http://127.0.0.1:{cls.server.server_port}{PRODUCTION_PREFIX}'
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        cls.playwright=sync_playwright().start()
        cls.browser=cls.playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.temp.cleanup()

    def setUp(self):
        self.server.current_root=ROOT
        self.server.missing=''
        self.server.unreachable=False
        self.ctx=self.browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        self.addCleanup(self.ctx.close)

    def set_offline(self,offline):
        # Older Chromium CDP may keep a worker's fetch network-active while its tab is offline.
        self.server.unreachable=offline
        self.ctx.set_offline(offline)

    def page(self,old=False):
        self.server.current_root=self.old if old else ROOT
        page=self.ctx.new_page()
        page.set_default_timeout(12000)
        page.goto(self.url)
        return page

    def unlock(self,page,new=False,password=PASSWORD):
        expect(page.locator('#unlockForm')).to_be_visible(timeout=20000)
        page.locator('#password').fill(password)
        if new:
            page.locator('#confirmPass').fill(password)
        page.locator('#unlockForm button').click()
        expect(page.locator('#gate')).to_be_hidden(timeout=25000)

    def wait_worker(self,page):
        page.wait_for_function('!!navigator.serviceWorker.controller',timeout=45000)

    def wait_for_result(self,page,expression,arg=None):
        deadline=time.monotonic()+45
        while time.monotonic()<deadline:
            try:
                result=page.evaluate(expression,arg)
                if result:
                    return result
            except Error as error:
                if 'Execution context was destroyed' not in str(error):
                    raise
            page.wait_for_timeout(100)
        self.fail(f'Browser condition timed out: {expression}')

    def wait_release(self,page,version='financehub-v310rc1'):
        return self.wait_for_result(page,"""async(version)=>{
         const controller=navigator.serviceWorker.controller;
         if(!controller)return false;
         return new Promise(resolve=>{
          const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(false)},300);
          channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data===version&&controller.scriptURL)};
          controller.postMessage({type:'FINANCEHUB_WORKER_RELEASE'},[channel.port2]);
         });
        }""",version)

    def manifest_identity(self,page):
        return page.evaluate("""async ()=>{
         const manifestURL=new URL(document.querySelector('link[rel=manifest]').href);
         const manifest=await (await fetch(manifestURL)).json();
         const start=new URL(manifest.start_url,manifestURL);
         return [manifest.name,manifest.short_name,manifest.display,start.href,
          new URL(manifest.scope||'./',start).href,new URL(manifest.id||start.href,start).href,
          manifest.icons.map(icon=>new URL(icon.src,manifestURL).href)];
        }""")

    def seed_old(self,page):
        self.wait_worker(page)
        # V2 reloads on its first controller change. Settle that initial launch before changing the server.
        try:
            page.reload()
        except Error as error:
            if 'net::ERR_ABORTED' not in str(error):
                raise
            page.wait_for_function("""()=>document.readyState==='complete'&&
             performance.getEntriesByType('navigation')[0]?.type==='reload'""")
        self.wait_worker(page)
        expect(page.locator('header small')).to_contain_text('V2.3.0')
        self.unlock(page,new=True)
        page.evaluate("""async content=>{
         const date=today();
         const booking={id:'legacy-booking',date,type:'out',cents:2719,description:'Synthetische Altbuchung',
           category:'Mobilität',account:'Altkonto',fixed:false};
         const docs=[{id:'legacy-contract',name:'Synthetischer Altvertrag',filename:'vertrag.pdf',
           mime:'application/pdf',content,folder:'Verträge',text:'Fiktiver Vertrag für den Start',
           invoice:{vendor:'Mustervertrag',number:'SYN-34219',amount:0,category:'Verträge',
             date,status:'',meta:{kind:'Vertrag / Vertragsänderung',end:'2031-02-20'}}}];
         const rule={id:'legacy-rule',name:'Altvertrag Folgebeitrag',start:'2030-01-01',interval:12,
           type:'out',cents:4580,account:'Altkonto',cursor:0};
         const next={...state(),data:[booking],accounts:['Altkonto'],docs,rules:[rule]};
         await persist(next);apply(next);render();extras();
         localStorage.setItem('financehub-theme','light');
         localStorage.setItem('financehub-lock-time','15');
        }""",base64.b64encode(ATTACHMENT).decode())
        page.locator('#settingsBtn').click()
        with page.expect_download() as downloaded:
            page.locator('#export').click()
        return downloaded.value.path().read_bytes()

    def install_update(self,page,version):
        self.server.current_root=version
        page.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update())')
        self.wait_for_result(page,"async () => !!(await navigator.serviceWorker.getRegistration())?.waiting")

    def test_direct_upgrade_and_original_backup_rollback(self):
        old=self.page(old=True)
        old_backup=self.seed_old(old)
        identity=self.manifest_identity(old)
        self.install_update(old,ROOT)
        old.close()
        upgraded=self.page()
        expect(upgraded.locator('header small')).to_have_text('PERSONAL FINANCE · V3.1.0 RC1')
        self.wait_release(upgraded)
        self.assertEqual(self.manifest_identity(upgraded),identity)
        self.unlock(upgraded)
        self.assertEqual(upgraded.evaluate("""async ()=>[
         data[0].description, data[0].cents, accounts[0], docs[0].invoice.number, docs[0].invoice.meta.end,
         rules[0].name, localStorage.getItem('financehub-theme'), $('lockTime').value,
         await readAttachment(docs[0].id), (await legacyVault()).version, storedHeader.version
        ]"""),['Synthetische Altbuchung',2719,'Altkonto','SYN-34219','2031-02-20',
              'Altvertrag Folgebeitrag','light','15',base64.b64encode(ATTACHMENT).decode(),2,3])
        upgraded.evaluate("""async ()=>{
         const next={...state(),data:[...data,{...data[0],id:'v3-only',description:'Nur in V3'}]};
         await persist(next);apply(next)
        }""")
        self.set_offline(True)
        upgraded.reload()
        expect(upgraded.locator('header small')).to_have_text('PERSONAL FINANCE · V3.1.0 RC1')
        self.unlock(upgraded)
        self.assertEqual(upgraded.evaluate('data.length'),2)
        # Observe the change from the V3 controller before enabling the V2 deployment.
        upgraded.evaluate('window.previousController=navigator.serviceWorker.controller')
        self.server.current_root=self.old
        self.set_offline(False)
        upgraded.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update())')
        self.wait_for_result(upgraded,"""async()=>{
         const keys=await caches.keys();
         return !!navigator.serviceWorker.controller&&
          navigator.serviceWorker.controller!==window.previousController&&keys.includes('financehub-v230');
        }""")
        upgraded.close()
        upgraded=self.page(old=True)
        expect(upgraded.locator('header small')).to_contain_text('V2.3.0')
        self.unlock(upgraded)
        self.assertEqual(upgraded.evaluate('data.map(b=>b.id)'),['legacy-booking'])
        self.assertEqual(self.manifest_identity(upgraded),identity)
        upgraded.evaluate("""async()=>{const next={...state(),data:[]};await persist(next);apply(next)}""")
        upgraded.locator('#settingsBtn').click()
        upgraded.on('dialog',lambda dialog:dialog.accept(PASSWORD) if dialog.type=='prompt' else dialog.accept())
        upgraded.locator('#import').set_input_files({'name':'v230.json','mimeType':'application/json','buffer':old_backup})
        upgraded.wait_for_function("data.some(row=>row.id==='legacy-booking')")
        self.assertEqual(upgraded.evaluate('docs[0].content'),base64.b64encode(ATTACHMENT).decode())
        # Re-deploying V3 uses the already migrated vault. V2 can never overwrite it.
        self.install_update(upgraded,ROOT)
        upgraded.close()
        forward_again=self.page()
        self.wait_release(forward_again)
        self.unlock(forward_again)
        self.assertEqual(forward_again.evaluate('data.map(b=>b.id)'),['legacy-booking','v3-only'])

    def test_production_v30_migrates_all_data_without_modifying_its_tresor(self):
        self.server.current_root=self.v30
        old=self.ctx.new_page()
        old.goto(self.url)
        self.wait_release(old,'financehub-v300')
        self.unlock(old,new=True)
        content=base64.b64encode(ATTACHMENT).decode()
        seed="""async content=>{
         const next={...state(),accounts:['Synthetisches Testkonto'],
          data:[{id:'current-booking',date:'2027-01-02',type:'out',cents:2734,description:'Synthetisch',account:'Synthetisches Testkonto'}],
          docs:[{id:'current-doc',name:'Fiktiver Nachweis',mime:'application/pdf',content,text:'Fiktive Anlage',contractId:'contract'}],
          contracts:[{id:'contract',name:'Fiktiver Vertrag',start:'2027-01-01',interval:12,cents:1000,property:'home'}],
          properties:[{id:'home',name:'Fiktives Objekt',cost:9000000,units:[],valuations:[]}],
          credits:[{id:'loan',name:'Fiktive Finanzierung',principal:120000,start:'2027-01-01',annualBps:0,payment:10000,property:'home'}]};
         await persist(next);apply(next);
         localStorage.setItem('financehub-theme','light');
         localStorage.setItem('financehub-lock-time','15');
         return JSON.stringify(await readVault({full:true}));
        }"""
        source=old.evaluate(seed,content)
        worker_url=self.wait_release(old,'financehub-v300')
        identity=self.manifest_identity(old)
        self.install_update(old,ROOT)
        old.close()
        page=self.page()
        self.assertEqual(self.wait_release(page),worker_url)
        # An application shell requested during activation can still come from the old controller.
        page.reload()
        expect(page.locator('header small')).to_contain_text('V3.1.0 RC1')
        self.assertEqual(self.manifest_identity(page),identity)
        self.unlock(page)
        self.assertEqual(page.evaluate('[data[0].cents,docs[0].contractId,contracts[0].property,credits[0].property,properties[0].units]'),
                         [2734,'contract','home','home',[]])
        self.assertEqual(page.evaluate('readAttachment("current-doc")'),content)
        self.assertEqual(page.evaluate("[localStorage.getItem('financehub-theme'),localStorage.getItem('financehub-lock-time'),finance31.dashboard.length]"),
                         ['light','15',4])
        self.assertEqual(page.evaluate('legacyVault().then(x=>JSON.stringify(x))'),source)
        page.evaluate("""async ()=>{
         const next={...state(),finance31:{...finance31,dashboard:['summary']}};
         await persist(next);apply(next);
        }""")
        self.assertEqual(page.evaluate('legacyVault().then(x=>JSON.stringify(x))'),source)
        page.reload()
        self.unlock(page)
        self.assertEqual(page.evaluate('finance31.dashboard'),['summary'])
        self.assertEqual(page.evaluate('CURRENT_DB'),'financehub-secure-v31')

    def test_production_v30_encrypted_backup_reauthenticates_in_v31(self):
        self.server.current_root=self.v30
        old=self.ctx.new_page()
        old.goto(self.url)
        self.wait_release(old,'financehub-v300')
        self.unlock(old,new=True)
        content=base64.b64encode(ATTACHMENT).decode()
        before=old.evaluate("""async content=>{
         const next={...state(),docs:[{id:'portable',name:'Fiktive Sicherung',mime:'application/pdf',content}]};
         await persist(next);apply(next);
         return JSON.stringify(await readVault({full:true}));
        }""",content)
        old.close()
        separate=self.browser.new_context(service_workers='block')
        self.addCleanup(separate.close)
        self.server.current_root=ROOT
        page=separate.new_page()
        page.goto(self.url)
        self.unlock(page,new=True,password='ZielSicherung31!')
        page.evaluate("""async input=>{
         const restored=await restoreVault(new File([input],'sicherung.json'),'Testpasswort123',()=>true);
         apply(restored);
        }""",before)
        self.assertEqual(page.evaluate("readAttachment('portable')"),content)
        self.assertFalse(page.evaluate("input=>storedHeader.salt===JSON.parse(input).salt",before))
        page.reload()
        self.unlock(page,password='ZielSicherung31!')
        self.assertEqual(page.evaluate('docs[0].id'),'portable')

    def test_failed_migration_can_retry_with_legacy_bytes_unmodified(self):
        old=self.page(old=True)
        original=self.seed_old(old)
        self.install_update(old,ROOT)
        old.close()
        page=self.page()
        page.evaluate("""()=>{
         const put=IDBObjectStore.prototype.put;
         IDBObjectStore.prototype.put=function(value,key){
          const result=put.call(this,value,key);
          if(this.transaction.db.name===CURRENT_DB&&this.name==='vault'&&key==='main')this.transaction.abort();
          return result;
         };
        }""")
        page.locator('#password').fill(PASSWORD)
        page.locator('#unlockForm button').click()
        expect(page.locator('#gateError')).to_contain_text('Entsperren fehlgeschlagen')
        self.assertIsNone(page.evaluate('readVault().then(x=>x)'))
        self.assertEqual(page.evaluate('legacyVault().then(x=>JSON.stringify(x))').encode(),original)
        page.reload()
        self.unlock(page)
        self.assertEqual(page.evaluate('data[0].id'),'legacy-booking')

    def test_incomplete_worker_update_keeps_old_cache_until_retry(self):
        page=self.page(old=True)
        self.seed_old(page)
        self.server.missing='vault.js'
        self.server.current_root=ROOT
        page.evaluate("""async()=>{
         const r=await navigator.serviceWorker.getRegistration();
         await new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('Kein fehlgeschlagener Worker')),25000);
          r.addEventListener('updatefound',()=>r.installing.addEventListener('statechange',function(){
           if(this.state==='redundant'){clearTimeout(timeout);resolve()}
          }));
          r.update().catch(reject);
         });
        }""")
        self.assertEqual(page.evaluate('data[0].id'),'legacy-booking')
        self.assertTrue(page.evaluate("caches.keys().then(keys=>keys.includes('financehub-v230')&&!keys.includes('financehub-v310rc1'))"))
        self.set_offline(True)
        page.reload()
        expect(page.locator('header small')).to_contain_text('V2.3.0')
        self.set_offline(False)
        self.server.missing=''
        self.install_update(page,ROOT)
        page.close()
        page=self.page()
        expect(page.locator('header small')).to_contain_text('V3.1.0 RC1')
        self.unlock(page)
        self.assertEqual(page.evaluate('data[0].cents'),2719)

    def test_legacy_worker_cached_partial_shell_does_not_open_or_migrate_vault(self):
        page=self.page(old=True)
        self.seed_old(page)
        self.server.current_root=ROOT
        self.server.missing='vault.js'
        page.reload()
        expect(page.locator('header small')).to_contain_text('V3.1.0 RC1')
        expect(page.locator('#gateText')).to_contain_text('Update noch nicht vollständig')
        expect(page.locator('#unlockForm')).to_be_hidden()
        self.assertFalse(page.evaluate("""async()=>
         (await indexedDB.databases()).some(db=>db.name==='financehub-secure-v31')"""))
        self.set_offline(True)
        page.reload()
        expect(page.locator('#gateText')).to_contain_text('Update noch nicht vollständig')
        expect(page.locator('#unlockForm')).to_be_hidden()
        self.set_offline(False)
        self.server.missing=''
        page.reload()
        self.unlock(page)
        self.assertEqual(page.evaluate('data[0].id'),'legacy-booking')

    def test_update_button_activates_and_reloads_only_after_confirmation(self):
        page=self.page()
        self.unlock(page,new=True)
        self.wait_worker(page)
        future=Path(self.temp.name)/'future'
        future.mkdir(exist_ok=True)
        for name in ('index.html','manifest.json','icon-192.png','icon-512.png','core.js','ledger.js','documents.js','planning.js','updates.js','vault.js','property.js','portfolio.js','scenarios.js','v31-ui.js','document-links.js'):
            shutil.copyfile(ROOT/name,future/name)
        content=(future/'index.html').read_text().replace('<title>FinanceHub</title>','<title>FinanceHub Updateprobe</title>')
        (future/'index.html').write_text(content)
        shutil.copytree(ROOT/'vendor',future/'vendor',dirs_exist_ok=True)
        (future/'sw.js').write_text((ROOT/'sw.js').read_text().replace("CACHE='financehub-v310rc1'","CACHE='financehub-v301-test'"))
        self.server.current_root=future
        # The actual online listener performs an update check, keeping the open app intact until activation.
        page.evaluate("window.dispatchEvent(new Event('online'))")
        page.locator('#settingsBtn').click()
        self.wait_for_result(page,"async () => !!(await navigator.serviceWorker.getRegistration())?.waiting")
        expect(page.locator('#updateStatus')).to_contain_text('Update ist bereit')
        self.assertFalse(page.evaluate("fetch('./index.html').then(r=>r.text()).then(html=>html.includes('FinanceHub Updateprobe'))"))
        page.once('dialog',lambda dialog:dialog.dismiss())
        page.locator('#update').click()
        expect(page.locator('#gate')).to_be_hidden()
        page.once('dialog',lambda dialog:dialog.accept())
        page.locator('#update').click()
        expect(page.locator('#gate')).to_be_visible(timeout=45000)
        self.unlock(page)
        self.assertTrue(page.evaluate("caches.keys().then(keys=>keys.includes('financehub-v301-test'))"))
        self.wait_release(page,'financehub-v301-test')
        self.assertEqual(page.title(),'FinanceHub Updateprobe')

    def test_actual_v230_backup_restores_into_current_vault(self):
        old=self.page(old=True)
        backup=self.seed_old(old)
        self.install_update(old,ROOT)
        old.close()
        page=self.page()
        self.unlock(page)
        page.evaluate("""async()=>{const next={...state(),data:[],docs:[]};await persist(next);apply(next);render();extras()}""")
        page.locator('#settingsBtn').click()
        page.on('dialog',lambda dialog:dialog.accept(PASSWORD) if dialog.type=='prompt' else dialog.accept())
        page.locator('#import').set_input_files({'name':'alt.json','mimeType':'application/json','buffer':backup})
        page.wait_for_function("data.length===1 && docs.length===1")
        self.assertEqual(page.evaluate('readAttachment(docs[0].id)'),base64.b64encode(ATTACHMENT).decode())

    def test_v1_encrypted_backup_keeps_destination_password(self):
        page=self.page()
        self.unlock(page,new=True)
        backup=page.evaluate("""async content=>{
         const s=random(16),iv=random(12),key=await derive('AltesTestPasswort197',s);
         const plain={...state(),accounts:['Synthetisches V1-Konto'],docs:[{
          id:'v1-fixture',name:'Altbackup V1',text:'Fiktiv',mime:'application/pdf',filename:'v1.pdf',content
         }]};
         const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(plain)));
         return JSON.stringify({version:1,salt:b64(s),iv:b64(iv),cipher:b64(new Uint8Array(cipher))});
        }""",base64.b64encode(ATTACHMENT).decode())
        page.locator('#settingsBtn').click()
        page.on('dialog',lambda dialog:dialog.accept('AltesTestPasswort197') if dialog.type=='prompt' else dialog.accept())
        page.locator('#import').set_input_files({'name':'alt-v1.json','mimeType':'application/json','buffer':backup.encode()})
        page.wait_for_function("docs.some(d=>d.id==='v1-fixture')")
        page.reload()
        self.unlock(page)
        self.assertEqual(page.evaluate("""async()=>[accounts[0],await readAttachment('v1-fixture')]"""),
                         ['Synthetisches V1-Konto',base64.b64encode(ATTACHMENT).decode()])

    def test_build7_integrity_backup_restores_through_attachment_callback(self):
        page=self.page()
        self.unlock(page,new=True)
        result=page.evaluate("""async content=>{
         const sourceSalt=random(16),password='SynthetischAltformat1',key=await derive(password,sourceSalt);
         const values={...state(),docs:[{id:'alt',name:'Build 7',content:undefined}],'file:alt':content};
         values.__integrity=Object.keys(values).sort();
         const parts={};
         for(const [name,value] of Object.entries(values))parts[name]=await encryptPart(2,key,name,value);
         const input={version:2,integrity:1,salt:b64(sourceSalt),parts};
         const restored=await restoreVault(backupBlob(input),password,()=>true);
         apply(restored);
         return [vaultEnvelope.version,restored.docs[0].content===undefined,await readAttachment('alt')];
        }""",base64.b64encode(ATTACHMENT).decode())
        self.assertEqual(result,[3,True,base64.b64encode(ATTACHMENT).decode()])

    def test_retained_ciphertext_is_reused_and_verified_for_same_key_restore(self):
        page=self.page()
        self.unlock(page,new=True)
        result=page.evaluate("""async content=>{
         const docs=[{id:'same',name:'Gleicher Schlüssel',content}];
         await persist({...state(),docs});
         const existing=await readStoredPart('file:same',storedHeader);
         const backup=backupBlob(await readVault({full:true,expected:storedHeader}));
         const restored=await restoreVault(backup,'Testpasswort123',()=>true);
         apply(restored);
         const after=await readStoredPart('file:same',storedHeader);
         return [existing.iv===after.iv,existing.cipher===after.cipher,await readAttachment('same')];
        }""",base64.b64encode(ATTACHMENT).decode())
        self.assertEqual(result,[True,True,base64.b64encode(ATTACHMENT).decode()])

    def test_same_revision_backup_keeps_intact_ciphertext_and_repairs_corruption(self):
        page=self.page()
        self.unlock(page,new=True)
        result=page.evaluate("""async ([content,password])=>{
         const original={...state(),docs:['keep','repair'].map(id=>({id,name:id,content}))};
         await persist(original);apply(original);
         const envelope=await readVault({full:true});
         const backup=backupBlob(envelope);
         const tx=db.transaction('parts','readwrite');
         tx.objectStore('parts').put({...envelope.parts['file:repair'],cipher:'unusable'},'file:repair');
         await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
         const written=[],put=IDBObjectStore.prototype.put;
         IDBObjectStore.prototype.put=function(value,name){
          if(this.name==='parts'&&name.startsWith('file:'))written.push(name);
          return put.call(this,value,name);
         };
         try{
          const restored=await restoreVault(backup,password,()=>true);
          apply(restored);
          return [written,await readAttachment('keep'),await readAttachment('repair')];
         }finally{IDBObjectStore.prototype.put=put}
        }""",[base64.b64encode(ATTACHMENT).decode(),PASSWORD])
        self.assertEqual(result,[['file:repair'],base64.b64encode(ATTACHMENT).decode(),base64.b64encode(ATTACHMENT).decode()])

    def test_large_corrupt_backup_does_not_replace_current_snapshot(self):
        page=self.page()
        self.unlock(page,new=True)
        result=page.evaluate("""async()=>{
         const originalRevision=storedHeader.revision,s=random(16),password='ArchivTestPasswort123';
         const key=await derive(password,s);
         const bytes=b64(new Uint8Array(512*1024).fill(17));
         const docs=Array.from({length:18},(_,i)=>({id:'s'+i,name:'Synthetischer Dateiblock',content:bytes}));
         const input=await seal({...state(),docs},key,s);
         const part=input.parts['file:s17'];
         part.cipher=(part.cipher[0]==='A'?'B':'A')+part.cipher.slice(1);
         let confirmed=false,refused=false;
         try{await restoreVault(backupBlob(input),password,()=>{confirmed=true;return true})}
         catch{refused=true}
         return [refused,confirmed,originalRevision===storedHeader.revision,
          (await readVault()).parts['file:s0']===undefined];
        }""")
        self.assertEqual(result,[True,False,True,True])


if __name__=='__main__':
    unittest.main(verbosity=2)
