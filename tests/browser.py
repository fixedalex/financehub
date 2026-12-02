import os, threading, functools, unittest
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class BrowserTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=str(ROOT)))
  threading.Thread(target=cls.server.serve_forever,daemon=True).start()
  cls.url=f'http://127.0.0.1:{cls.server.server_port}/'
  cls.p=sync_playwright().start(); cls.browser=cls.p.chromium.launch()
 @classmethod
 def tearDownClass(cls):
  cls.browser.close(); cls.p.stop(); cls.server.shutdown(); cls.server.server_close()
 def setUp(self):
  self.ctx=self.browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); self.page=self.ctx.new_page(); self.page.set_default_timeout(10000); self.errors=[]; self.page.on('pageerror',lambda e:self.errors.append(str(e))); self.page.goto(self.url); self.unlock(True)
 def tearDown(self):
  self.ctx.close(); self.assertEqual(self.errors,[])
 def unlock(self,new=False,password='Testpasswort123'):
  p=self.page; p.locator('#password').fill(password)
  if new:p.locator('#confirmPass').fill(password)
  p.locator('#unlockForm button[type=submit], #unlockForm button:not([type])').first.click(); expect(p.locator('#gate')).to_be_hidden(timeout=15000)
 def test_booking_reload(self):
  p=self.page; p.locator('[data-page=capture]').click(); p.locator('#newOut').click(); p.locator('#amount').fill('12.34'); p.locator('#description').fill('CI Testbuchung'); p.locator('#form button[type=submit], #form button:not([type])').first.click()
  p.wait_for_function("data.some(x=>x.description==='CI Testbuchung')"); p.reload(); self.unlock(); self.assertEqual(p.evaluate("data.filter(x=>x.description==='CI Testbuchung').map(x=>x.cents)"),[1234])
 def test_service_worker(self):
  self.assertTrue(self.page.evaluate('''async()=>{return await Promise.race([navigator.serviceWorker.ready.then(()=>true),new Promise(r=>setTimeout(()=>r(false),10000))])}'''))
if __name__=='__main__':unittest.main(verbosity=2)
