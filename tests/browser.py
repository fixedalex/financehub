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
        self.assertNotIn('Synthetischer Altbestand', p.evaluate('vaultRaw'))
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
        self.assertEqual(p.evaluate('JSON.parse(vaultRaw).version'), 1)
        self.unlock()
        self.assertEqual(p.evaluate('[storedHeader.storage, JSON.parse(vaultRaw).integrity, accounts[0]]'),
                         [3, 2, 'Synthetisches Altkonto'])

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
        self.assertEqual(p.evaluate('[JSON.parse(vaultRaw).integrity, docs[0].content]'), [2, 'U1lOVEg='])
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
        old = p.evaluate('JSON.parse(vaultRaw).parts.data')
        self.booking()
        self.assertTrue(p.evaluate("""async part => {
          const backup=JSON.parse(vaultRaw);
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


if __name__ == '__main__':
    unittest.main(verbosity=2)
