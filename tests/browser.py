import base64
import functools
import json
import os
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PASSWORD = 'Testpasswort123'
INVOICE = 'Musterwerk GmbH\nRechnung Nr. SYN-123456\nRechnungsdatum 02.01.2025\nGesamtbetrag 12,34 EUR'


class TestHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if self.command == 'GET' and len(args) > 1 and str(args[1]).startswith('5'):
            super().log_message(fmt, *args)


class TestServer(ThreadingHTTPServer):
    request_queue_size = 64


def text_pdf():
    stream = (
        b'BT /F1 14 Tf 50 780 Td (Musterwerk GmbH) Tj 0 -25 Td '
        b'(Rechnung Nr. SYN-123456) Tj 0 -25 Td (Gesamtbetrag 12,34 EUR) Tj ET'
    )
    objects = [
        b'<</Type /Catalog /Pages 2 0 R>>',
        b'<</Type /Pages /Kids [3 0 R] /Count 1>>',
        b'<</Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>',
        b'<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
        b'<</Length %d>>\nstream\n' % len(stream) + stream + b'\nendstream',
    ]
    pdf = b'%PDF-1.4\n'
    offsets = []
    for number, item in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += b'%d 0 obj\n' % number + item + b'\nendobj\n'
    xref = len(pdf)
    pdf += b'xref\n0 6\n0000000000 65535 f \n'
    pdf += b''.join(b'%010d 00000 n \n' % offset for offset in offsets)
    return pdf + b'trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n' % xref


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(TestHandler, directory=str(ROOT))
        cls.server = TestServer(('127.0.0.1', 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}/'
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.ctx = self.browser.new_context(
            viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True
        )
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(10000)
        self.errors = []
        self.external_requests = []
        self.ctx.on('request', lambda request: self.external_requests.append(request.url)
                    if request.url.startswith(('http://', 'https://')) and not request.url.startswith(self.url) else None)
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.addCleanup(self.ctx.close)
        self.page.goto(self.url)

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.external_requests, [])

    def unlock(self, new=False, password=PASSWORD, page=None):
        p = page or self.page
        p.locator('#password').fill(password)
        if new:
            p.locator('#confirmPass').fill(password)
        p.locator('#unlockForm button').click()
        expect(p.locator('#gate')).to_be_hidden(timeout=15000)

    def booking(self, description='CI Testbuchung', amount='12.34'):
        p = self.page
        p.locator('[data-page=capture]').click()
        p.locator('#newOut').click()
        p.locator('#amount').fill(amount)
        p.locator('#description').fill(description)
        p.locator('#category').fill('Sonstiges')
        p.get_by_role('button', name='Speichern', exact=True).click()
        expect(p.locator('#recent')).to_contain_text(description)

    def scan(self, pdf=None):
        p = self.page
        p.locator('[data-page=capture]').click()
        p.locator('#newImport').click()
        if pdf is not None:
            p.locator('#docFile').set_input_files({
                'name': 'synthetisch.pdf', 'mimeType': 'application/pdf', 'buffer': pdf,
            })
            expect(p.locator('#ocr')).to_be_enabled()

    def offline(self):
        self.page.wait_for_function('!!navigator.serviceWorker.controller', timeout=30000)
        self.ctx.set_offline(True)

    def test_booking_reload(self):
        self.unlock(new=True)
        self.booking()
        self.page.reload()
        self.unlock()
        expect(self.page.locator('#recent')).to_contain_text('CI Testbuchung')
        self.assertEqual(self.page.evaluate('data.map(x => x.cents)'), [1234])

    def test_service_worker(self):
        self.unlock(new=True)
        self.booking()
        self.offline()
        self.page.reload()
        self.unlock()
        expect(self.page.locator('#recent')).to_contain_text('CI Testbuchung')

    def test_plaintext_migration(self):
        p = self.page
        p.evaluate("""() => localStorage.setItem('financehub-v01', JSON.stringify([
          {id:'legacy',date:today(),type:'in',cents:2222,description:'Synthetischer Altbestand',
           category:'Sonstiges',account:'Standardkonto'}]))""")
        p.reload()
        self.unlock(new=True)
        expect(p.locator('#recent')).to_contain_text('Synthetischer Altbestand')
        self.assertEqual(p.evaluate("localStorage.getItem('financehub-v01')"), None)
        self.assertNotIn('Synthetischer Altbestand', p.evaluate('JSON.stringify(vaultEnvelope)'))
        p.reload()
        self.unlock()
        expect(p.locator('#recent')).to_contain_text('Synthetischer Altbestand')

    def test_encrypted_v1_migration(self):
        p = self.page
        p.evaluate("""async password => {
          const s=crypto.getRandomValues(new Uint8Array(16)), k=await derive(password,s);
          const iv=crypto.getRandomValues(new Uint8Array(12));
          const old={data:[],accounts:['Synthetisches Altkonto'],rules:[],docs:[]};
          const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(old)));
          const tx=db.transaction('vault','readwrite');
          tx.objectStore('vault').put(JSON.stringify({version:1,salt:b64(s),iv:b64(iv),cipher:b64(new Uint8Array(cipher))}),'main');
          await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""", PASSWORD)
        p.reload()
        p.locator('#password').fill('FalschesPasswort123')
        p.locator('#unlockForm button').click()
        expect(p.locator('#gateError')).to_contain_text('Entsperren fehlgeschlagen')
        self.assertEqual(p.evaluate('vaultEnvelope.version'), 1)
        self.unlock()
        self.assertEqual(p.evaluate('[storedHeader.storage, vaultEnvelope.version, accounts[0]]'),
                         [3, 3, 'Synthetisches Altkonto'])

    def test_build7_split_vault_migrates_with_attachment(self):
        p = self.page
        p.evaluate("""async password => {
          const s=crypto.getRandomValues(new Uint8Array(16)), k=await derive(password,s);
          const parts={}, sections={data:[],accounts:['Standardkonto'],rules:[],
            docs:[{id:'sample',name:'Synthetische Altdatei'}],'file:sample':'U1lOVEg='};
          sections.__integrity=Object.keys(sections).sort();
          for(const [name,value] of Object.entries(sections)){
            const iv=crypto.getRandomValues(new Uint8Array(12));
            const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name)},
              k,enc.encode(JSON.stringify(value)));
            parts[name]={iv:b64(iv),cipher:b64(new Uint8Array(cipher))};
          }
          const tx=db.transaction(['vault','parts'],'readwrite');
          for(const [name,part] of Object.entries(parts))tx.objectStore('parts').put(part,name);
          tx.objectStore('vault').put({storage:3,version:2,integrity:1,salt:b64(s),names:Object.keys(parts)},'main');
          await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""", PASSWORD)
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('async ()=>[vaultEnvelope.version, await readAttachment(docs[0].id)]'), [3, 'U1lOVEg='])
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('docs[0].name'), 'Synthetische Altdatei')

    def test_backup_verification_restore_and_tamper(self):
        self.unlock(new=True)
        self.booking()
        p = self.page
        p.locator('#settingsBtn').click()
        with p.expect_download() as exported:
            p.locator('#export').click()
        original = exported.value.path().read_bytes()
        self.assertNotIn(b'CI Testbuchung', original)
        damaged = json.loads(original)
        del damaged['parts']['accounts']
        messages = []

        def accept_and_record(dialog):
            messages.append(dialog.message)
            dialog.accept(PASSWORD) if dialog.type == 'prompt' else dialog.accept()

        p.on('dialog', accept_and_record)
        p.locator('#verifyFile').set_input_files({
            'name': 'backup.json', 'mimeType': 'application/json', 'buffer': original,
        })
        expect(p.locator('#verifyFile')).to_have_value('')
        self.assertTrue(any('1 Buchungen' in msg for msg in messages))
        p.locator('#verifyFile').set_input_files({
            'name': 'bad.json', 'mimeType': 'application/json', 'buffer': json.dumps(damaged).encode(),
        })
        expect(p.locator('#verifyFile')).to_have_value('')
        self.assertTrue(any('Prüfung fehlgeschlagen' in msg for msg in messages))
        self.booking('Zweite Testbuchung')
        p.locator('#settingsBtn').click()
        p.locator('#import').set_input_files({'name': 'backup.json', 'mimeType': 'application/json', 'buffer': original})
        p.wait_for_function('data.length === 1')
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('data.map(x=>x.description)'), ['CI Testbuchung'])

    def test_backup_rejects_mixed_snapshots(self):
        self.unlock(new=True)
        p = self.page
        old = p.evaluate('vaultEnvelope.parts.data')
        self.booking()
        self.assertTrue(p.evaluate("""async part => {
          const backup=structuredClone(vaultEnvelope);
          backup.parts.data=part;
          try { await openVault(backup,secret); return false; }
          catch (e) { return e.message.includes('verändert'); }
        }""", old))

    def test_concurrent_tab_cannot_overwrite(self):
        self.unlock(new=True)
        tab = self.ctx.new_page()
        tab.goto(self.url)
        self.unlock(page=tab)
        self.booking()
        message = tab.evaluate("""async () => {
          try { await persist({...state(),accounts:['Veralteter Tab']}); return ''; }
          catch(e) { return e.message; }
        }""")
        self.assertIn('in einem anderen Tab', message)
        tab.close()
        self.page.reload()
        self.unlock()
        expect(self.page.locator('#recent')).to_contain_text('CI Testbuchung')

    def test_payment_auto_links_unique_booking_and_reopens_on_delete(self):
        self.unlock(new=True)
        self.booking('Musterwerk GmbH SYN-123456')
        self.scan(text_pdf())
        p = self.page
        p.locator('#docName').fill('Synthetische Rechnung')
        p.locator('#ivVendor').fill('Musterwerk GmbH')
        p.locator('#ivNumber').fill('SYN-123456')
        p.locator('#ivDate').fill(p.evaluate('today()'))
        p.locator('#ivAmount').fill('12.34')
        p.locator('#ivStatus').select_option('open')
        p.locator('#docAdd').click()
        expect(p.locator('#docs')).to_contain_text('Synthetische Rechnung')
        self.assertTrue(p.evaluate("docs[0].invoice.status==='paid' && data[0].documentId===docs[0].id"))
        p.locator('[data-page=book]').click()
        p.once('dialog', lambda d: d.accept())
        p.get_by_role('button', name='Löschen', exact=True).click()
        p.wait_for_function("docs[0].invoice.status==='open' && data.length===0")

    def test_payment_matching_rejects_ambiguity_and_non_invoice(self):
        self.unlock(new=True)
        result = self.page.evaluate("""() => {
          const row={id:'x',type:'out',cents:1234,date:today(),description:'Musterwerk SYN-123456'};
          const invoice={amount:1234,date:today(),number:'SYN-123456',status:'open'};
          const doc={id:'a',invoice};
          const two=reconcile([row],[doc,{...doc,id:'b'}]);
          const nonInvoice=reconcile([row],[{...doc,invoice:{...invoice,meta:{kind:'Gehaltsabrechnung'}}}]);
          return [two.data[0].documentId,nonInvoice.data[0].documentId];
        }""")
        self.assertEqual(result, [None, None])

    def test_manual_payment_creates_exactly_one_booking(self):
        self.unlock(new=True)
        self.scan(text_pdf())
        p = self.page
        p.locator('#docName').fill('Rechnung ohne vorhandene Zahlung')
        p.locator('#ivAmount').fill('42')
        p.locator('#ivStatus').select_option('open')
        p.locator('#docAdd').click()
        expect(p.locator('#docs')).to_contain_text('Rechnung ohne vorhandene Zahlung')
        p.locator('[data-page=dash]').click()
        p.locator('#openInvoices').get_by_role('button', name='Als bezahlt markieren').click()
        p.locator('#payConfirm').click()
        expect(p.locator('#payDialog')).to_be_hidden()
        self.assertTrue(p.evaluate("data.length===1 && data[0].cents===4200 && docs[0].invoice.bookingId===data[0].id"))
        p.reload()
        self.unlock()
        self.assertTrue(p.evaluate("data.length===1 && docs[0].invoice.status==='paid'"))

    def test_ocr_retry_and_cancellation(self):
        self.unlock(new=True)
        result = self.page.evaluate("""async () => {
          const report=[];
          const success=await runOCRAttempts(async n=>{
            if(n===1)throw Error('synthetisch');
            return 'Musterwerk Rechnung Gesamtbetrag 12,34 EUR';
          },()=>true,(reason,n)=>report.push([reason,n]));
          const cancelled=await runOCRAttempts(()=>{throw Error('Darf nicht laufen')},()=>false,()=>{});
          return [success,cancelled,report];
        }""")
        self.assertEqual(result, ['success', 'cancelled', [['error', 1]]])

    def test_document_types_and_image_geometry(self):
        self.unlock(new=True)
        result = self.page.evaluate("""texts => {
          const c=document.createElement('canvas'); c.width=c.height=160;
          const ctx=c.getContext('2d'); ctx.fillStyle='black';ctx.fillRect(0,0,160,160);
          ctx.fillStyle='white';ctx.fillRect(20,25,120,110);
          const corrected=correctedOCRCanvas(c);
          return [texts.map(t=>{const z=interpretDoc(t);return [z.meta.kind,z.amount]}),
                  corrected.width,corrected.height];
        }""", [INVOICE, 'Gehaltsabrechnung Januar 2025\nBrutto 2000,00 EUR\nNetto 1400,00 EUR'])
        self.assertEqual(result[0][0], ['Rechnung', 1234])
        self.assertEqual(result[0][1][0], 'Gehaltsabrechnung')
        self.assertTrue(100 < result[1] < 130 and 95 < result[2] < 115)

    def test_offline_pdf_text(self):
        self.unlock(new=True)
        self.offline()
        self.scan(text_pdf())
        p = self.page
        p.locator('#ocr').click()
        expect(p.locator('#ocrResult')).to_contain_text('Text erkannt', timeout=45000)
        self.assertIn('SYN-123456', p.locator('#docText').input_value())

    def test_offline_photo_ocr(self):
        self.unlock(new=True)
        self.offline()
        self.scan()
        p = self.page
        image = p.evaluate("""() => {
          const c=document.createElement('canvas'); c.width=1000; c.height=520;
          const ctx=c.getContext('2d'); ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
          ctx.fillStyle='black';ctx.font='42px sans-serif';
          ['Musterwerk GmbH','Rechnung SYN-123456','Rechnungsdatum 02.01.2025','Gesamtbetrag 12,34 EUR']
            .forEach((line,i)=>ctx.fillText(line,80,100+i*80));
          return c.toDataURL('image/png').split(',')[1];
        }""")
        p.locator('#docFile').set_input_files({
            'name': 'rechnung.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(image),
        })
        p.locator('#ocr').click()
        expect(p.locator('#ocrResult')).to_contain_text('Text erkannt', timeout=90000)
        self.assertIn('Musterwerk', p.locator('#docText').input_value())

    def test_vehicle_and_contract_are_editable_and_persist(self):
        self.unlock(new=True)
        p = self.page
        p.locator('[data-page=assets]').click()
        p.locator('#vehicleName').fill('Testfahrzeug')
        p.locator('#vehicleKm').fill('1200')
        p.locator('#vehicleForm button').first.click()
        expect(p.locator('#vehicleList')).to_contain_text('1200 km')
        p.locator('#vehicleList').get_by_role('button', name='Bearbeiten').click()
        p.locator('#vehicleKm').fill('1300')
        p.locator('#vehicleForm button').first.click()
        expect(p.locator('#vehicleList')).to_contain_text('1300 km')
        p.locator('#contractName').fill('Synthetischer Vertrag')
        p.locator('#contractAmount').fill('120')
        p.locator('#contractInterval').select_option('12')
        p.locator('#contractForm button').first.click()
        expect(p.locator('#contractMonthly')).to_contain_text('10,00')
        p.locator('#managedContracts').get_by_role('button', name='Bearbeiten').click()
        p.locator('#contractAmount').fill('240')
        p.locator('#contractForm button').first.click()
        expect(p.locator('#contractMonthly')).to_contain_text('20,00')
        p.reload()
        self.unlock()
        p.locator('[data-page=assets]').click()
        expect(p.locator('#vehicleList')).to_contain_text('1300 km')
        expect(p.locator('#contractMonthly')).to_contain_text('20,00')
        p.once('dialog', lambda dialog: dialog.accept())
        p.locator('#managedContracts').get_by_role('button', name='Beenden').click()
        expect(p.locator('#managedContracts')).to_contain_text('Beendet')
        expect(p.locator('#contractMonthly')).to_contain_text('0,00')

    def test_mobile_navigation_no_horizontal_overflow(self):
        self.unlock(new=True)
        p = self.page
        for width in (320, 390, 412):
            p.set_viewport_size({'width': width, 'height': 844})
            for route in ('dash', 'book', 'capture', 'archive', 'assets'):
                p.locator(f'[data-page={route}]').tap()
                expect(p.locator(f'#{route}')).to_be_visible()
                self.assertTrue(p.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, route))
        self.scan()
        self.assertTrue(p.evaluate('document.documentElement.scrollWidth <= innerWidth'))


    def test_rc1_integrity_manifest_migrates_losslessly(self):
        p = self.page
        p.evaluate("""async password=>{
         const s=crypto.getRandomValues(new Uint8Array(16)),k=await derive(password,s);
         const sections={data:[],accounts:['Konto RC1'],rules:[],docs:[]};
         const parts={};
         async function add(name,value){
          const iv=crypto.getRandomValues(new Uint8Array(12));
          const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name)},
           k,enc.encode(JSON.stringify(value)));
          parts[name]={iv:b64(iv),cipher:b64(new Uint8Array(cipher))};
         }
         for(const [name,value] of Object.entries(sections))await add(name,value);
         await add('__integrity',Object.keys(parts).sort().map(name=>[name,parts[name].iv]));
         const tx=db.transaction(['vault','parts'],'readwrite');
         for(const [name,part] of Object.entries(parts))tx.objectStore('parts').put(part,name);
         tx.objectStore('vault').put({storage:3,version:2,integrity:2,salt:b64(s),names:Object.keys(parts)},'main');
         await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""", PASSWORD)
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('[vaultEnvelope.version,accounts]'), [3,['Konto RC1']])
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('accounts'), ['Konto RC1'])

    def test_authenticated_malformed_records_are_rejected(self):
        self.unlock(new=True)
        self.assertTrue(self.page.evaluate("""async ()=>{
         const malformed=await seal({...state(),data:[{
          id:'broken',date:'2025-02-31',type:'out',cents:1000,description:'Synthetisch'
         }]},secret,salt);
         try{await openVault(malformed,secret);return false}catch(error){return error.message.includes('Buchungen')}
        }"""))

    def test_v3_cannot_be_downgraded_by_stripping_header(self):
        self.unlock(new=True)
        for version in (2, 3):
            with self.subTest(version=version):
                self.assertTrue(self.page.evaluate("""async version=>{
                 const copy=structuredClone(vaultEnvelope);copy.version=version;
                 delete copy.integrity;delete copy.parts.__integrity;
                 try{await openVault(copy,secret);return false}catch{return true}
                }""", version))

    def test_ciphertext_and_part_names_are_authenticated(self):
        self.unlock(new=True)
        cases = {
            'ciphertext': "copy.parts.accounts.cipher=(copy.parts.accounts.cipher[0]==='A'?'B':'A')+copy.parts.accounts.cipher.slice(1);",
            'swap': "[copy.parts.accounts,copy.parts.docs]=[copy.parts.docs,copy.parts.accounts];",
            'additional': "copy.parts.impostor=copy.parts.accounts;",
            'manifest': "copy.parts.__integrity.iv=copy.parts.docs.iv;",
        }
        for label, change in cases.items():
            with self.subTest(change=label):
                self.assertTrue(self.page.evaluate("""async ()=>{
                 const copy=structuredClone(vaultEnvelope);""" + change + """
                 try{await openVault(copy,secret);return false}catch{return true}
                }"""))

    def test_missing_vault_header_does_not_offer_fresh_setup(self):
        self.unlock(new=True)
        self.page.evaluate("""async ()=>{
          const tx=db.transaction('vault','readwrite');tx.objectStore('vault').delete('main');
          await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""")
        self.page.reload()
        expect(self.page.locator('#gateText')).to_contain_text('Datenspeicher nicht verfügbar')
        expect(self.page.locator('#unlockForm')).to_be_hidden()

    def test_indexeddb_abort_keeps_previous_revision_and_rows(self):
        self.unlock(new=True)
        self.booking()
        result = self.page.evaluate("""async ()=>{
         const revision=storedHeader.revision;
         const original=IDBObjectStore.prototype.put;
         let staged=false;
         IDBObjectStore.prototype.put=function(value,key){
          const request=original.call(this,value,key);
          if(this.name==='vault'&&key==='main'){staged=true;this.transaction.abort()}
          return request;
         };
         try{
          await persist({...state(),data:[]});
          return [false,false,false];
         }catch{
          return [staged,storedHeader.revision===revision,data.length===1];
         }finally{IDBObjectStore.prototype.put=original}
        }""")
        self.assertEqual(result, [True, True, True])
        self.page.reload()
        self.unlock()
        expect(self.page.locator('#recent')).to_contain_text('CI Testbuchung')

    def test_lock_discards_scan_form_and_previews(self):
        self.unlock(new=True)
        self.scan(text_pdf())
        p = self.page
        p.locator('#docText').fill('Synthetische vertrauliche Notiz')
        p.locator('#settingsBtn').click()
        p.locator('#lock').click()
        expect(p.locator('#gate')).to_be_visible()
        self.assertEqual(p.evaluate('[docs.length,pages.length,originalFile,generatedPDF,secret]'),
                         [0,0,None,None,None])
        expect(p.locator('#docText')).to_have_value('')

    def test_search_combines_terms_and_paginates(self):
        self.unlock(new=True)
        p = self.page
        p.evaluate("""()=>{docs=Array.from({length:105},(_,i)=>({id:String(i),name:'Synthetisch '+i,
          text:i===104?'Große Prüfung Alpha':'Übliche Notiz Beta',invoice:{}}));extras()}""")
        p.locator('[data-page=archive]').click()
        expect(p.locator('#docs article')).to_have_count(50)
        p.locator('#archiveNext').click()
        expect(p.locator('#archiveCount')).to_contain_text('51–100')
        p.locator('#docSearch').fill('PRUFUNG grosse alpha')
        expect(p.locator('#docs article')).to_have_count(1)
        expect(p.locator('#docs')).to_contain_text('104')
        p.locator('#docSearch').fill('Alpha Beta')
        expect(p.locator('#docs article')).to_have_count(0)

    def test_ocr_field_evidence_rejects_conflict_and_single_guess(self):
        self.unlock(new=True)
        result = self.page.evaluate("""()=>{
         const base={meta:{kind:'Rechnung'},vendor:'Synthetisch',date:'2025-01-02',amount:1234};
         const alternative={...base,vendor:'synthetisch',number:'REF-12345',amount:1400};
         const disagreement=mergeOCRFields(base,[alternative]);
         const single=mergeOCRFields(base,[{...base,number:'REF-12345'}]);
         const agreed=mergeOCRFields(base,[{...base,number:'REF-12345'},{...base,number:'REF-12345'}]);
         return [disagreement.amount,disagreement.meta.evidence.amount,
          single.number,single.meta.evidence.number,agreed.number,agreed.meta.evidence.number];
        }""")
        self.assertEqual(result, [None,'Widerspruch',None,'Nicht übernommen','REF-12345','Übereinstimmend'])

    def test_parser_document_layouts_and_missing_fields(self):
        self.unlock(new=True)
        fixtures = [
            ('invoice', INVOICE, 'Rechnung', 1234),
            ('english invoice', 'Example Services Ltd\nInvoice number INV-12345\nInvoice date: 2025-01-02\nAmount due 120.00 EUR', 'Rechnung', 12000),
            ('tax notice', 'Finanzamt Musterregion\nSteuerbescheid für das vergangene Kalenderjahr\nFestgesetzte Einkommensteuer', 'Steuerbescheid', 0),
            ('lease', 'Wohnraum Mietvertrag über eine Wohnung\nVermieter und Mieter vereinbaren die Nutzungsbedingungen.', 'Vertrag / Vertragsänderung', 0),
            ('insurance policy', 'Versicherungsschein\nVersicherungsnummer 123456789\nVersicherungsschutz ab Januar.', 'Vertrag / Vertragsänderung', 0),
            ('cancellation receipt', 'Wir haben Ihre Kündigung erhalten. Der Kundenservice wird das Schreiben bearbeiten.', 'Kündigungseingang', 0),
            ('cancellation end', 'Bestätigung Ihrer Kündigung. Ihr Vertrag endet am 31.12.2025. Vielen Dank für Ihre Nachricht.', 'Kündigung / Vertragsende', 0),
            ('salary', 'Gehaltsabrechnung für Januar\nArbeitgeber Musterfirma\nBrutto 2000,00 EUR\nNetto 1400,00 EUR', 'Gehaltsabrechnung', 0),
            ('bank statement', 'Kontoauszug für Standardkonto\nEröffnungsbestand und Schlussbestand für Januar', 'Kontoauszug', 0),
            ('ordinary letter', 'Sehr geehrte Kundin\nWir senden Ihnen die angeforderten Unterlagen zu. Beste Grüße.', 'Allgemeines Schreiben', 0),
            ('OCR noise', 'xx I11 0x 12,34', 'Allgemeines Schreiben', 0),
            ('conflicting totals', INVOICE+'\nRechnungsbetrag 99,00 EUR', 'Rechnung', 0),
            ('conflicting receipt', 'Muster Marktstand\nKassenbon vom 02.01.2025\nGesamtbetrag 12,34 EUR\nBarzahlung 14,00 EUR', 'Kassenbon', 0),
            ('receipt', 'Muster Marktstand\nKassenbon vom 02.01.2025\nGesamtbetrag 12,34 EUR\nBarzahlung 12,34 EUR', 'Kassenbon', 1234),
        ]
        for label, text, kind, amount in fixtures:
            with self.subTest(layout=label):
                result = self.page.evaluate("text=>{const r=interpretDoc(text);return [r.meta.kind,r.amount]}", text)
                self.assertEqual(result, [kind,amount])

    def test_composable_photo_ocr_on_two_degraded_pages(self):
        self.unlock(new=True)
        self.offline()
        self.scan()
        p = self.page
        files = []
        for name, line in [('one', 'Musterwerk Rechnung'), ('two', 'Erkannte zweite Seite')]:
            image = p.evaluate("""line=>{
             const c=document.createElement('canvas');c.width=950;c.height=460;
             const ctx=c.getContext('2d');ctx.fillStyle='#777';ctx.fillRect(0,0,c.width,c.height);
             ctx.fillStyle='#dedede';ctx.fillRect(35,25,870,410);
             ctx.filter='blur(0.7px)';ctx.fillStyle='#444';ctx.font='42px sans-serif';
             [line,'Synthetische Dokumentenprobe','Gesamtbetrag 12,34 EUR'].forEach((value,i)=>ctx.fillText(value,80,115+i*100));
             return c.toDataURL('image/png').split(',')[1];
            }""", line)
            files.append({'name':name+'.png','mimeType':'image/png','buffer':base64.b64decode(image)})
        p.locator('#docFile').set_input_files(files)
        expect(p.locator('#pageList')).to_contain_text('Seite 2')
        p.locator('#ocr').click()
        expect(p.locator('#ocrResult')).to_contain_text('Text erkannt', timeout=90000)
        text = p.locator('#docText').input_value().lower()
        self.assertIn('musterwerk',text)
        self.assertIn('zweite seite',text)

    def test_booking_category_requires_explicit_learning_and_can_be_reused(self):
        self.unlock(new=True)
        p = self.page
        p.locator('[data-page=capture]').click()
        p.locator('#newOut').click()
        p.locator('#description').fill('Muster-Werkstatt')
        p.locator('#category').fill('Auto')
        p.locator('#amount').fill('11.22')
        p.locator('#learnCategory').check()
        p.get_by_role('button',name='Speichern',exact=True).click()
        expect(p.locator('#recent')).to_contain_text('Muster-Werkstatt')
        p.reload()
        self.unlock()
        p.locator('[data-page=capture]').click()
        p.locator('#newOut').click()
        p.locator('#description').fill('muster-werkstatt')
        expect(p.locator('#category')).to_have_value('Auto')
        p.locator('#description').fill('anderer synthetischer Text')
        expect(p.locator('#category')).to_have_value('')

    def test_property_unit_and_loan_ui_round_trip(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#propertyName').fill('Testimmobilie')
        p.locator('#propertyCost').fill('250000')
        p.locator('#propertyUnits').fill('Nord\nSüd')
        p.locator('#propertyForm').get_by_role('button', name='Immobilie speichern').click()
        expect(p.locator('#propertyList')).to_contain_text('Testimmobilie')
        p.locator('[data-page=capture]').click()
        p.locator('#newIn').click()
        p.locator('#description').fill('Synthetische Miete')
        p.locator('#amount').fill('250')
        p.locator('#category').fill('Mieteinnahmen')
        p.locator('#bookProperty').select_option(label='Testimmobilie')
        p.locator('#bookUnit').select_option(label='Nord')
        p.get_by_role('button',name='Speichern',exact=True).click()
        expect(p.locator('#recent')).to_contain_text('Synthetische Miete')
        p.locator('[data-page=assets]').click()
        expect(p.locator('#propertyList')).to_contain_text('Nord · Einnahmen 250,00')
        for field,value in [('Name','Testkredit'),('Principal','1000'),('Rate','0'),('Payment','400'),('Start','2025-01-31'),('Extra','1;250')]:
            p.locator('#credit'+field).fill(value)
        p.locator('#creditProperty').select_option(label='Testimmobilie')
        p.locator('#creditForm').get_by_role('button',name='Kreditplan speichern').click()
        expect(p.locator('#creditRows tr')).to_have_count(2)
        expect(p.locator('#creditRows')).to_contain_text('28.02.2025')
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('[properties[0].units.length,credits.length,Boolean(data[0].unitId)]'),[2,1,True])

    def test_contract_contribution_change_and_reminder(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#contractName').fill('Synthetischer Planvertrag')
        p.locator('#contractAmount').fill('20')
        today=p.evaluate('today()')
        p.locator('#contractStart').fill(today)
        p.locator('#contractNotice').fill(today)
        p.locator('#contractChanges').fill(today+';25,50')
        p.locator('#contractForm').get_by_role('button',name='Vertrag speichern').click()
        expect(p.locator('#contractMonthly')).to_contain_text('25,50')
        expect(p.locator('#planRows tr').first).to_contain_text('25,50')
        p.locator('[data-page=dash]').click()
        expect(p.locator('#contractReminders')).to_contain_text('Synthetischer Planvertrag')


    def add_payment_document(self, name, amount, kind='Rechnung'):
        self.scan(text_pdf()+name.encode())
        p=self.page
        p.locator('#docName').fill(name)
        p.locator('#docKind').select_option(kind)
        p.locator('#ivAmount').fill(amount)
        if kind=='Rechnung':
            p.locator('#ivStatus').select_option('open')
        p.locator('#docAdd').click()
        expect(p.locator('#docs')).to_contain_text(name)

    def test_attachment_read_is_deferred_to_the_selected_file(self):
        self.unlock(new=True)
        self.add_payment_document('Synthetische Datei A','20')
        self.add_payment_document('Synthetische Datei B','30')
        self.ctx.add_init_script("""(()=>{
          window.fileReads=[];
          const get=IDBObjectStore.prototype.get;
          IDBObjectStore.prototype.get=function(key){
           if(this.name==='parts'&&String(key).startsWith('file:'))fileReads.push(key);
           return get.call(this,key);
          };
        })()""")
        self.page.reload()
        self.unlock()
        self.assertEqual(self.page.evaluate('fileReads'),[])
        p=self.page
        p.locator('[data-page=archive]').click()
        expect(p.locator('#docs')).to_contain_text('Synthetische Datei A')
        with p.expect_download() as downloaded:
            p.locator('#docs article').filter(has_text='Synthetische Datei A').get_by_role('button',name='Öffnen').click()
        self.assertEqual(downloaded.value.path().read_bytes(),text_pdf()+b'Synthetische Datei A')
        self.assertEqual(p.evaluate('fileReads'),p.evaluate("[docs.find(d=>d.name.endsWith(' A')).id].map(id=>'file:'+id)"))
        self.assertFalse(p.evaluate("Object.entries(vaultEnvelope.parts).some(([k,p])=>k.startsWith('file:')&&p.cipher)"))

    def test_metadata_save_does_not_read_or_encrypt_retained_attachment(self):
        self.unlock(new=True)
        self.add_payment_document('Synthetischer Anhang','25')
        p=self.page
        old=p.evaluate("vaultEnvelope.parts['file:'+docs[0].id].iv")
        p.reload()
        self.unlock()
        p.evaluate("""()=>{
          window.fileReads=[];
          const get=IDBObjectStore.prototype.get;
          IDBObjectStore.prototype.get=function(key){
           if(this.name==='parts'&&String(key).startsWith('file:'))fileReads.push(key);
           return get.call(this,key);
          };
        }""")
        self.booking()
        self.assertEqual(p.evaluate('fileReads'),[])
        self.assertEqual(p.evaluate("vaultEnvelope.parts['file:'+docs[0].id].iv"),old)

    def test_tampered_attachment_is_refused_when_opened_and_in_export(self):
        self.unlock(new=True)
        self.add_payment_document('Beschädigter synthetischer Anhang','30')
        p=self.page
        p.evaluate("""async ()=>{
         const tx=db.transaction('parts','readwrite'), store=tx.objectStore('parts'), name='file:'+docs[0].id;
         const get=store.get(name);
         get.onsuccess=()=>{
          const part=get.result;
          part.cipher=(part.cipher[0]==='A'?'B':'A')+part.cipher.slice(1);
          store.put(part,name);
         };
         await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""")
        p.reload()
        self.unlock()
        p.locator('[data-page=archive]').click()
        p.on('dialog',lambda dialog:dialog.accept())
        with p.expect_event('dialog') as unreadable:
            p.locator('#docs').get_by_role('button',name='Öffnen').click()
        self.assertIn('Dokument konnte nicht geöffnet',unreadable.value.message)
        p.locator('#settingsBtn').click()
        with p.expect_event('dialog') as unexportable:
            p.locator('#export').click()
        self.assertIn('Sicherung fehlgeschlagen',unexportable.value.message)

    def test_attachment_read_checks_revision_in_second_tab(self):
        self.unlock(new=True)
        self.add_payment_document('Datei im parallelen Tab','90')
        p=self.page
        tab=self.ctx.new_page()
        tab.goto(self.url)
        self.unlock(page=tab)
        self.booking()
        self.assertIn('anderen Tab',tab.evaluate("""async ()=>{
         try{await readAttachment(docs[0].id);return ''}catch(error){return error.message}
        }"""))
        tab.close()

    def test_partial_payment_and_installments_round_trip(self):
        self.unlock(new=True)
        self.add_payment_document('Synthetischer Ratenkauf','120')
        p=self.page
        p.locator('#docs').get_by_role('button',name='Bezahlt markieren').click()
        p.locator('#payPlanSection summary').click()
        now=p.evaluate('today()')
        next_month=p.evaluate('FinanceHubCore.addMonths(today(),1)')
        p.locator('#payPlan').fill(now+';20\n'+next_month+';100')
        p.locator('#paySavePlan').click()
        expect(p.locator('#payDialog')).to_be_hidden()
        p.locator('#docs').get_by_role('button',name='Bezahlt markieren').click()
        p.locator('#payAmount').fill('13.57')
        p.locator('#payConfirm').click()
        expect(p.locator('#payDialog')).to_be_hidden()
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate("""()=>{
         const ledger=FinanceHubLedger.index(docs,data);
         return [data[0].cents,docs[0].invoice.installments.length,
           FinanceHubLedger.pendingPayments(docs[0],ledger,today()).map(x=>x.cents)]
        }"""),[1357,2,[-643,-10000]])
        p.locator('[data-page=book]').click()
        p.once('dialog',lambda dialog:dialog.accept())
        p.get_by_role('button',name='Löschen',exact=True).click()
        p.wait_for_function("data.length===0")
        self.assertEqual(p.evaluate('FinanceHubLedger.settlement(docs[0],FinanceHubLedger.index(docs,data)).remaining'),12000)

    def test_credit_offset_and_refund_are_distinct_cash_operations(self):
        self.unlock(new=True)
        self.add_payment_document('Rechnung zur Verrechnung','50')
        self.add_payment_document('Gutschrift zur Verrechnung','14','Gutschrift / Erstattung')
        p=self.page
        p.locator('#docs article').filter(has_text='Gutschrift zur Verrechnung').get_by_role('button',name='Gutschrift / Erstattung').click()
        p.locator('#payTarget').select_option(label='Rechnung zur Verrechnung')
        p.locator('#payApplyCredit').click()
        expect(p.locator('#payDialog')).to_be_hidden()
        self.assertEqual(p.evaluate("""()=>{
          const ledger=FinanceHubLedger.index(docs,data);
          return [data.length,FinanceHubLedger.settlement(docs.find(d=>d.name.startsWith('Rechnung')),ledger).remaining]
        }"""),[0,3600])
        self.add_payment_document('Gutschrift für Rückzahlung','8.50','Gutschrift / Erstattung')
        p.locator('#docs article').filter(has_text='Gutschrift für Rückzahlung').get_by_role('button',name='Gutschrift / Erstattung').click()
        p.locator('#payConfirm').click()
        expect(p.locator('#payDialog')).to_be_hidden()
        self.assertEqual(p.evaluate('data.map(x=>[x.type,x.cents,x.settlementKind])'),[['in',850,'refund']])

    def test_loan_link_updates_cash_forecast_and_property_breakdown(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#propertyName').fill('Objekt Kreditprobe')
        p.locator('#propertyCost').fill('100000')
        p.locator('#propertyForm').get_by_role('button',name='Immobilie speichern').click()
        expect(p.locator('#propertyList')).to_contain_text('Objekt Kreditprobe')
        for field,value in [('Name','Kreditprobe'),('Principal','1000'),('Rate','0'),('Payment','100'),('Start',p.evaluate('today()'))]:
            p.locator('#credit'+field).fill(value)
        p.locator('#creditProperty').select_option(label='Objekt Kreditprobe')
        p.locator('#creditForm').get_by_role('button',name='Kreditplan speichern').click()
        expect(p.locator('#creditRows tr')).to_have_count(10)
        p.locator('[data-page=capture]').click()
        p.locator('#newOut').click()
        p.locator('#description').fill('Synthetische Kreditrate')
        p.locator('#category').fill('Kredit')
        p.locator('#amount').fill('35')
        p.locator('#bookLoan').select_option(label='Kreditprobe')
        p.locator('#bookLoanDate').select_option(p.evaluate('today()'))
        p.get_by_role('button',name='Speichern',exact=True).click()
        expect(p.locator('#recent')).to_contain_text('Synthetische Kreditrate')
        p.locator('[data-page=assets]').click()
        expect(p.locator('#propertyList')).to_contain_text('Schuldendienst 35,00')
        self.assertEqual(p.evaluate("""()=>{
         const first=FinanceHubCore.forecast({start:today(),months:12,opening:0,credits,rows:data})[0];
         return [first.loans,first.booked,first.net];
        }"""),[-6500,-3500,-10000])

    def test_real_ocr_of_skewed_shadowed_photo(self):
        self.unlock(new=True)
        self.offline()
        self.scan()
        p=self.page
        image=p.evaluate("""()=>{
         const c=document.createElement('canvas');c.width=1250;c.height=760;
         const ctx=c.getContext('2d');ctx.fillStyle='#444';ctx.fillRect(0,0,c.width,c.height);
         ctx.translate(615,365);ctx.rotate(-.083);ctx.transform(1,.025,.07,1,0,0);
         const shade=ctx.createLinearGradient(-480,0,480,0);
         shade.addColorStop(0,'#a4a4a4');shade.addColorStop(.4,'#e1e1dc');shade.addColorStop(1,'#fafaf5');
         ctx.fillStyle=shade;ctx.fillRect(-520,-260,1040,520);
         ctx.fillStyle='#262626';ctx.font='45px sans-serif';ctx.filter='blur(0.65px)';
         ['Werkstatt Lindenberg','Rechnung Nummer R-913991','Erledigte Reparaturarbeiten','Gesamtbetrag 420,15 EUR']
          .forEach((line,i)=>ctx.fillText(line,-435,-100+i*100));
         return c.toDataURL('image/jpeg',.65).split(',')[1];
        }""")
        p.locator('#docFile').set_input_files({'name':'schatten.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(image)})
        p.locator('#ocr').click()
        expect(p.locator('#ocrResult')).to_contain_text('Text erkannt',timeout=90000)
        self.assertIn('Lindenberg',p.locator('#docText').input_value())
        self.assertEqual(p.locator('#ivAmount').input_value(),'420.15')

    def test_real_ocr_of_sideways_synthetic_receipt(self):
        self.unlock(new=True)
        self.offline()
        self.scan()
        p=self.page
        image=p.evaluate("""()=>{
         const c=document.createElement('canvas');c.width=540;c.height=1000;
         const ctx=c.getContext('2d');ctx.fillStyle='#eee';ctx.fillRect(0,0,c.width,c.height);
         ctx.translate(540,0);ctx.rotate(Math.PI/2);
         ctx.fillStyle='#111';ctx.font='43px sans-serif';
         ['Muster Laden am Hafen','Kassenbon vom 12.02.2025','Girocard 17,21 EUR','Gesamtbetrag 17,21 EUR']
          .forEach((line,i)=>ctx.fillText(line,75,105+i*95));
         return c.toDataURL('image/png').split(',')[1];
        }""")
        p.locator('#docFile').set_input_files({'name':'seitenlage.png','mimeType':'image/png','buffer':base64.b64decode(image)})
        p.locator('#ocr').click()
        expect(p.locator('#ocrResult')).to_contain_text('Text erkannt',timeout=90000)
        self.assertIn('Kassenbon',p.locator('#docText').input_value())
        self.assertEqual(p.locator('#ivAmount').input_value(),'17.21')

    def test_mobile_dashboard_preferences_and_encrypted_portfolio_round_trip(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=planning31]').click()
        p.get_by_text('Depot und Vermögensverlauf',exact=True).click()
        p.locator('#asset31Name').fill('Synthetischer ETF')
        p.locator('#asset31Class').select_option('ETFs')
        p.locator('#asset31Yield').fill('1.50')
        p.locator('#asset31Moves').fill('2025-01-03;Kauf;2,5;100\n2025-02-01;Verkauf;0,5;35\n2025-03-01;Dividende;;2')
        p.locator('#asset31Quotes').fill('2025-03-02;55')
        p.get_by_role('button',name='Position speichern').click()
        expect(p.locator('#asset31Rows')).to_contain_text('Synthetischer ETF')
        expect(p.locator('#asset31Rows')).to_contain_text('110,00')
        expect(p.locator('#asset31Rows')).to_contain_text('15,00')
        p.locator('#asset31History').click()
        expect(p.locator('#asset31HistoryRows tr')).to_have_count(24)
        p.locator('#settingsBtn').click()
        p.get_by_text('Übersichtsseite konfigurieren',exact=True).click()
        p.locator('#dashChoicesummary').uncheck()
        p.locator('#dashboard31Form button').click()
        expect(p.locator('#dashboard31Status')).to_have_text('Übersicht gespeichert.')
        p.reload()
        self.unlock()
        expect(p.locator('#dashCardsummary')).to_be_hidden()
        expect(p.locator('#dashboard31Assets')).to_contain_text('110,00')
        self.assertEqual(p.evaluate('finance31.portfolio[0].events.length'),3)

    def test_rental_cash_flow_vacancy_and_sale_from_mobile_forms(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#propertyName').fill('Grüner Hof')
        p.locator('#propertyCost').fill('200000')
        p.locator('#propertyUnits').fill('Nord\nSüd')
        p.get_by_role('button',name='Immobilie speichern').click()
        expect(p.locator('#propertyList')).to_contain_text('Grüner Hof')
        p.locator('[data-page=planning31]').click()
        p.locator('#rent31Property').select_option(label='Grüner Hof')
        for field,value in [('Year','2028'),('Equity','50000'),('Operating','100'),('Reserve','50')]:
            p.locator('#rent31'+field).fill(value)
        p.locator('#rent31Leases').fill('Nord;2028-07-01;;1000;150')
        p.get_by_role('button',name='Objektplan speichern').click()
        expect(p.locator('#rent31Result')).to_contain_text('75')
        expect(p.locator('#rent31Metrics')).to_contain_text('4.200,00')
        expect(p.locator('#rent31Rows tr')).to_have_count(12)
        p.get_by_text('Verkauf vergleichen',exact=True).click()
        for field,value in [('Date','2028-12-01'),('A','200000'),('B','250000'),('Fee','5'),('Other','1000')]:
            p.locator('#sale31'+field).fill(value)
        p.get_by_role('button',name='Preise vergleichen').click()
        expect(p.locator('#sale31Result')).to_contain_text('189.000,00')
        expect(p.locator('#sale31Result')).to_contain_text('236.500,00')
        p.reload()
        self.unlock()
        p.locator('[data-page=planning31]').click()
        p.locator('#rent31Property').select_option(label='Grüner Hof')
        expect(p.locator('#rent31Leases')).to_have_value('Nord;2028-07-01;;1000;150')

    def test_automatic_annuity_and_refinancing_are_saved_and_projected(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#creditForm summary').click()
        for field,value in [('Name','Fiktive Annuität'),('Principal','1200'),('Rate','0'),('Term','12'),
                            ('Start','2028-01-01'),('FixedUntil','2028-06-30'),('Changes','7;12;6;')]:
            p.locator('#credit'+field).fill(value)
        p.get_by_role('button',name='Kreditplan speichern').click()
        expect(p.locator('#creditRows tr')).to_have_count(12)
        p.reload()
        self.unlock()
        self.assertEqual(p.evaluate('credits[0].rateChanges'),[{'month':7,'bps':1200,'term':6}])
        first,last,balance=p.evaluate("()=>{const r=FinanceHubCore.scheduleLoan(credits[0]);return [r.rows[0].regular,r.rows[6].regular,r.balance]}")
        self.assertEqual(first,10000)
        self.assertGreater(last,10000)
        self.assertEqual(balance,0)
        self.assertEqual(p.evaluate("FinanceHubCore.forecast({start:'2028-01-01',months:12,opening:0,credits})[6].loans"),-last)

    def test_compare_only_loan_is_excluded_from_booking_and_forecast(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        for field,value in [('Name','Fiktive Variante'),('Principal','1200'),('Rate','4'),('Payment','120'),('Start','2028-01-01')]:
            p.locator('#credit'+field).fill(value)
        p.locator('#creditComparison').check()
        p.get_by_role('button',name='Kreditplan speichern').click()
        expect(p.locator('#creditSummary')).to_contain_text('Nur Vergleich')
        p.locator('[data-page=planning31]').click()
        p.get_by_text('Kreditvergleich',exact=True).click()
        expect(p.locator('#loans31A option').filter(has_text='Fiktive Variante')).to_have_count(1)
        p.locator('[data-page=capture]').click()
        p.locator('#newOut').click()
        self.assertNotIn('Fiktive Variante',p.locator('#bookLoan').text_content())
        self.assertEqual(p.evaluate("FinanceHubCore.forecast({start:'2028-01-01',months:12,opening:0,credits})[0].loans"),0)

    def test_scenario_from_mobile_form_preserves_cash_shortfall_and_named_goal(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=planning31]').click()
        p.get_by_text('Langfristige Szenarien und Sparziele',exact=True).click()
        for field,value in [('Name','Testplanung'),('Start','2028-01'),('Liquid','1000'),('Income','50')]:
            p.locator('#scenario31'+field).fill(value)
        p.locator('#scenario31Purchases').fill('2028-03-08;Fiktive Wärmepumpe;1400')
        p.locator('#scenario31Goals').fill('2028-02-08;Reserve;250')
        p.get_by_role('button',name='Szenario speichern und berechnen').click()
        expect(p.locator('#scenario31Result')).to_contain_text('Erstes Defizit 2028-03')
        expect(p.locator('#scenario31GoalsResult')).to_contain_text('Reserve')
        expect(p.locator('#scenario31Rows tr')).to_have_count(12)
        p.reload()
        self.unlock()
        p.locator('[data-page=planning31]').click()
        p.get_by_text('Langfristige Szenarien und Sparziele',exact=True).click()
        p.locator('#scenario31Pick').select_option(label='Testplanung')
        expect(p.locator('#scenario31Purchases')).to_have_value('2028-03-08;Fiktive Wärmepumpe;1400')
        expect(p.locator('#scenario31Result')).to_contain_text('Erstes Defizit 2028-03')

    def test_archive_object_suggestion_requires_confirmation_and_preserves_receipt_type(self):
        self.unlock(new=True)
        p=self.page
        p.locator('[data-page=assets]').click()
        p.locator('#propertyName').fill('Grüner Hof')
        p.locator('#propertyCost').fill('150000')
        p.get_by_role('button',name='Immobilie speichern').click()
        expect(p.locator('#propertyList')).to_contain_text('Grüner Hof')
        self.scan(text_pdf())
        p.locator('#docText').fill('Leistungsabrechnung\nVersicherung Fiktiv\nGrüner Hof\nVersicherungsleistung: 535,15 EUR')
        p.locator('#suggestDoc').click()
        expect(p.locator('#docProposalText')).to_contain_text('Grüner Hof')
        expect(p.locator('#docProperty')).to_have_value('')
        expect(p.locator('#docKind')).to_have_value('Versicherungsleistung')
        expect(p.locator('#docAmountsEvidence')).to_contain_text('535,15')
        p.locator('#docProposalAccept').click()
        expect(p.locator('#docProperty')).to_have_value(p.evaluate('properties[0].id'))
        p.locator('#docAdd').click()
        p.wait_for_function('docs.length===1')
        self.assertEqual(p.evaluate('[docs[0].property,docs[0].invoice.meta.kind,docs[0].invoice.status]'),
                         [p.evaluate('properties[0].id'),'Versicherungsleistung',''])

    def test_streamed_backup_can_be_restored_and_aborts_on_failed_file_write(self):
        self.unlock(new=True)
        self.add_payment_document('Synthetischer Stromanhang','25')
        p=self.page
        p.evaluate("""()=>{
         window.streamed={parts:[],closed:false,aborted:false,fail:false};
         window.showSaveFilePicker=async()=>({createWritable:async()=>({
          write:async part=>{if(streamed.fail&&streamed.parts.length>1)throw Error('Zieldatenträger voll');streamed.parts.push(part)},
          close:async()=>{streamed.closed=true},
          abort:async()=>{streamed.aborted=true;streamed.parts=[]},
         })});
         $('backupStream').hidden=false;
        }""")
        p.locator('#settingsBtn').click()
        p.locator('#backupStream').click()
        expect(p.locator('#backupStreamStatus')).to_have_text('Sicherung vollständig geschrieben und geprüft.')
        self.assertEqual(p.evaluate("""async password=>{
         const envelope=JSON.parse(streamed.parts.join(''));
         const clear=await openVault(envelope,await derive(password,un64(envelope.salt)));
         return [streamed.closed,streamed.aborted,clear.docs[0].name,clear.docs[0].content===await readAttachment(docs[0].id)];
        }""",PASSWORD),[True,False,'Synthetischer Stromanhang',True])
        p.evaluate('streamed={parts:[],closed:false,aborted:false,fail:true}')
        p.locator('#backupStream').click()
        expect(p.locator('#backupStreamStatus')).to_contain_text('Zieldatenträger voll')
        self.assertEqual(p.evaluate('[streamed.closed,streamed.aborted,streamed.parts.length,docs.length]'),[False,True,0,1])

    def test_missing_attachment_key_prevents_unlock(self):
        self.unlock(new=True)
        self.add_payment_document('Datei für Löschprobe','30')
        p=self.page
        p.evaluate("""async ()=>{
          const tx=db.transaction('parts','readwrite');tx.objectStore('parts').delete('file:'+docs[0].id);
          await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});
        }""")
        p.reload()
        expect(p.locator('#gateText')).to_contain_text('Datenspeicher nicht verfügbar')
        expect(p.locator('#unlockForm')).to_be_hidden()


if __name__ == '__main__':
    unittest.main(verbosity=2)
