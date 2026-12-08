"""Offline image-OCR acceptance on individually authored synthetic documents."""
import functools
import os
import threading
import unittest

from playwright.sync_api import sync_playwright
from browser import ROOT, TestHandler, TestServer

# Name, document-specific lines, expected classification and expected cents.
FIXTURES = [
    ('Werkstatt', 'Rechnung Nr. RR-41029|Reparatur und Inspektion|Rechnungsdatum 31.01.2025|Gesamtbetrag 108,57 EUR', 'Rechnung', 10857),
    ('Handwerk', 'Rechnungsnummer H-10073|Leistung im Treppenhaus|Rechnungsbetrag 784,15 EUR|Fällig am 20.02.2025', 'Rechnung', 78415),
    ('Praxis', 'Rechnung über Behandlungen|Leistungsübersicht und Eigenanteil|Eigenanteil 28,02 EUR|Datum 09.03.2025', 'Rechnung', 2802),
    ('Energie', 'Stromrechnung Januar 2025|Verbrauch und Grundpreis|Nachzahlungsbetrag 116,51 EUR', 'Rechnung', 11651),
    ('Wartung', 'Rechnung Wartungsvertrag|Durchgeführte Wartung und Material|Offener Betrag 25,00 EUR', 'Rechnung', 2500),
    ('Garten', 'Rechnung Gartenpflege|Baumpflege und Entsorgung|Zu zahlender Betrag 84,16 EUR', 'Rechnung', 8416),
    ('Transport', 'Rechnungsnummer L-78132|Transport und Anfahrt|Endbetrag 35,62 EUR', 'Rechnung', 3562),
    ('Material', 'Rechnung für Baumaterial|Gesamt brutto 840,26 EUR|Nettobetrag 706,10 EUR', 'Rechnung', 84026),
    ('Kurs', 'Rechnung für Schulungsmaterial|Zahlbetrag EUR 43,09|Bitte Referenz verwenden', 'Rechnung', 4309),
    ('Vermessung', 'Rechnungsdatum 2025-01-30|Rechnung für Vermessungsarbeiten|Gesamtpreis 310,10 EUR', 'Rechnung', 31010),
    ('Software', 'Invoice number INV-12345|Service and maintenance agreement|Amount due 120.00 EUR', 'Rechnung', 12000),
    ('Design', 'Invoice number D-80719|Design work and layouts|Invoice total 28.18 EUR', 'Rechnung', 2818),
    ('Reinigung', 'Rechnung für die Reinigung|Endbetrag 25,01 EUR|Hinweise zur Überweisung', 'Rechnung', 2501),
    ('Büro', 'Rechnungsnummer AR-70089|Büromaterial und Lieferkosten|Gesamtbetrag 1.234,56 EUR', 'Rechnung', 123456),
    ('Lieferung', 'Rechnung Lieferung Dezember|Zahlbar innerhalb 14 Tagen|Rechnungsbetrag brutto 91,28 EUR', 'Rechnung', 9128),
    ('Kopien', 'Rechnung vom Archivservice|Aktenkopien und Bereitstellung|Zu zahlen 10,04 EUR', 'Rechnung', 1004),
    ('Spedition', 'Invoice for shipping services|Statement of delivery|Balance due 1,099.08 EUR', 'Rechnung', 109908),
    ('Montage', 'Rechnung Montageleistungen|Bruttobetrag 7,30 EUR|Kleinunternehmer nach UStG', 'Rechnung', 730),
    ('Werkzeug', 'Rechnungsnummer W-42017|Bruttoentgelt 55,20 EUR|Anlage und Nutzung', 'Rechnung', 5520),
    ('Gerüst', 'Rechnung über Gerüstvermietung|Summe brutto 108,50 EUR|Zahlung an den Aussteller', 'Rechnung', 10850),
    ('Markt', 'Kassenbon vom 12.02.2025|Gemüse und Obst|Girocard 17,21 EUR|Gesamtbetrag 17,21 EUR', 'Kassenbon', 1721),
    ('Bäckerei', 'Kassenbeleg und Einkauf|Brot und Brötchen|Barzahlung 6,70 EUR|Summe 6,70 EUR', 'Kassenbon', 670),
    ('Kiosk', 'Kassenbon Nummer 140291|Zeitung und Schreibwaren|Summe 4,48 EUR|Girocard 4,48 EUR', 'Kassenbon', 448),
    ('Café', 'Kassenbon für Getränke|Kaffee und Gebäck|Bar bezahlt 9,40 EUR|Endbetrag 9,40 EUR', 'Kassenbon', 940),
    ('Blumen', 'Kassenbon Blumengeschäft|Bindearbeit und Blumen|Zahlung VISA 22,90 EUR|Gesamtbetrag 22,90 EUR', 'Kassenbon', 2290),
    ('Haushalt', 'Kassenbeleg und Warenübersicht|Haushaltswaren und Verpackung|Gesamtbetrag 7,08 EUR', 'Kassenbon', 708),
    ('Schreibwaren', 'Kassenbon Bonnummer 95114|Schreibpapier und Ordner|Mastercard 8,25 EUR|Total 8,25 EUR', 'Kassenbon', 825),
    ('Tierbedarf', 'Kassenbon vom Marktstand|Vogelfutter und Zubehör|EC-Karte 14,03 EUR|Summe 14,03 EUR', 'Kassenbon', 1403),
    ('Hofladen', 'Kassenbon für den Einkauf|Käse und Brot im Hofladen|Barzahlung 12,34 EUR|Gesamtbetrag 12,34 EUR', 'Kassenbon', 1234),
    ('Buchladen', 'Kassenbeleg für Lesestoff|Buch und Kalender|Gesamtbetrag 31,90 EUR|VISA 31,90 EUR', 'Kassenbon', 3190),
    ('Pfand', 'Gutschrift für Rücksendung|Pfand und Verpackung|Gutschriftbetrag 42,15 EUR', 'Gutschrift / Erstattung', 4215),
    ('Nachlass', 'Gutschrift zur Preisänderung|Nachlass für gelieferte Ware|Gutschriftsbetrag -8,12 EUR', 'Gutschrift / Erstattung', 812),
    ('Erstattung', 'Rückerstattung für Buchung|Bestätigung zur Retoure|Erstattungsbetrag 30,00 EUR', 'Gutschrift / Erstattung', 3000),
    ('Credit', 'Credit note for returned goods|Refund for the cancelled order|Credit total 19.00 EUR', 'Gutschrift / Erstattung', 1900),
    ('Refund', 'Refund from customer services|Returned goods and receipt|Refund amount EUR 4.15', 'Gutschrift / Erstattung', 415),
    ('Versicherungsrückzahlung', 'Rückerstattung aus Vertrag|Abrechnung des bisherigen Beitrags|Rückerstattungsbetrag 50,87 EUR', 'Gutschrift / Erstattung', 5087),
    ('Retoure', 'Gutschrift für die Retoure|Begleitbrief und Rückzahlung|Erstattungsbetrag 27,73 EUR', 'Gutschrift / Erstattung', 2773),
    ('Darlehen', 'Darlehensvertrag für die Finanzierung|Vereinbarte monatliche Raten|Einzelheiten zur Vertragslaufzeit', 'Vertrag / Vertragsänderung', 0),
    ('Miete', 'Mietvertrag über eine Wohnung|Vermieter und Mieter unterschreiben|Übergabeprotokoll und Hausordnung', 'Vertrag / Vertragsänderung', 0),
    ('Police', 'Versicherungsschein und Vertragsdaten|Versicherungsnummer 410592833|Versicherungsschutz ab Januar', 'Vertrag / Vertragsänderung', 0),
    ('Kündigungseingang', 'Wir haben Ihre Kündigung erhalten|Der Kundenservice prüft die Unterlagen|Vielen Dank für Ihre Nachricht', 'Kündigungseingang', 0),
    ('Kündigungsende', 'Bestätigung Ihrer Kündigung|Ihr Vertrag endet am 31.12.2025|Wir bedanken uns für Ihr Vertrauen', 'Kündigung / Vertragsende', 0),
    ('Kontoauszug', 'Kontoauszug für das Standardkonto|Alter Saldo und neuer Saldo|Einzelne Bewegungen im Januar', 'Kontoauszug', 0),
    ('Steuer', 'Steuerbescheid für das Kalenderjahr|Begründung und weitere Erläuterungen|Besteuerungsgrundlagen im Anhang', 'Steuerbescheid', 0),
    ('Gehalt', 'Gehaltsabrechnung für Januar|Arbeitgeber und Personalstelle|Brutto 2000,00 EUR|Netto 1400,00 EUR', 'Gehaltsabrechnung', 0),
    ('Allgemein', 'Sehr geehrte Kundin|Anbei die angeforderten Unterlagen|Wir bitten um Kenntnisnahme', 'Allgemeines Schreiben', 0),
    ('Fremdwährung USD', 'Rechnung Nr. R-10922|Lieferung internationaler Waren|Gesamtbetrag 24,50 USD', 'Rechnung', 0),
    ('Fremdwährung CHF', 'Rechnung über Serviceleistungen|Bescheinigung aus der Geschäftsstelle|Bruttobetrag 99,50 CHF', 'Rechnung', 0),
    ('Zwei Summen', 'Rechnung aus der Musterwerkstatt|Gesamtbetrag 41,00 EUR|Rechnungsbetrag 91,00 EUR', 'Rechnung', 0),
    ('Zwei Bargeldbeträge', 'Kassenbon für den Einkauf|Summe 12,34 EUR|Barzahlung 16,77 EUR', 'Kassenbon', 0),
    ('Steuernachzahlung', 'Steuerbescheid 2027|Festgesetzte Steuer: 431,52 EUR|Nachzahlung: 100,27 EUR', 'Steuerbescheid', 0,
     {'assessedTax':43152,'taxDue':10027}),
    ('Steuererstattung', 'Steuerbescheid 2028|Festgesetzte Steuer: 907,12 EUR|Steuererstattung: 56,02 EUR', 'Steuerbescheid', 0,
     {'assessedTax':90712,'taxRefund':5602}),
    ('Schadenregulierung', 'Schadenabrechnung|Fiktive Versicherung|Auszahlungsbetrag: 825,44 EUR', 'Versicherungsleistung', 0,
     {'benefit':82544}),
    ('Widersprüchliche Versicherungsleistung', 'Leistungsabrechnung|Fiktive Versicherung|Leistungsbetrag: 75,03 EUR|Auszahlungsbetrag: 61,25 EUR',
     'Versicherungsleistung', 0, {}),
]

DRAW = """async ([name,body,index])=>{
 const patterns=[
  {w:930,h:590,angle:0,bg:'#fafafa',left:48,font:37},
  {w:1000,h:650,angle:-.032,bg:'#f0efea',left:70,font:36},
  {w:920,h:600,angle:.027,bg:'#fffdf8',left:54,font:35},
  {w:1020,h:620,angle:0,bg:'#efeee5',left:82,font:38},
  {w:970,h:620,angle:-.016,bg:'#f4f4f4',left:64,font:36},
  {w:1050,h:670,angle:.022,bg:'#f3f5f0',left:58,font:38},
 ];
 const frame=patterns[index%patterns.length],canvas=document.createElement('canvas');
 canvas.width=frame.w;canvas.height=frame.h;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=index%6===1?'#545454':'#ddd';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(frame.angle);
 if(index%6===5)ctx.transform(1,.018,.046,1,0,0);
 const left=-canvas.width/2+24, top=-canvas.height/2+22;
 if(index%6===2||index%6===3){
  const light=ctx.createLinearGradient(left,0,-left,90);
  light.addColorStop(0,index%6===2?'#bcb9ac':'#dfdac8');light.addColorStop(1,'#faf9f2');
  ctx.fillStyle=light;
 }else ctx.fillStyle=frame.bg;
 ctx.fillRect(left,top,canvas.width-48,canvas.height-44);
 ctx.fillStyle='#192025';
 if(index%6===4){ctx.fillStyle='#bdd2df';ctx.fillRect(left+20,top+34,canvas.width-88,65);ctx.fillStyle='#192025'}
 ctx.font='bold 39px sans-serif';ctx.fillText('Muster Nordhang GmbH',left+frame.left,top+82);
 if(index%6===1){ctx.fillStyle='#46505a';ctx.fillRect(left+frame.left,top+106,canvas.width-180,2)}
 const lines=body.split('|');
 if(index%6===5)ctx.filter='blur(.5px)';
 lines.forEach((line,i)=>{
  ctx.font=(index%6===3?'bold ':'')+frame.font+'px '+(index%6===2?'serif':'sans-serif');
  ctx.fillStyle='#1b1b1b';
  ctx.fillText(line,left+frame.left+(index%6===4&&i>1?34:0),top+172+i*76);
 });
 let source=canvas;
 if(index%6===3){
  const copy=document.createElement('canvas');copy.width=canvas.width;copy.height=canvas.height;
  const image=await createImageBitmap(await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.52)));
  copy.getContext('2d').drawImage(image,0,0);image.close();source=copy;
 }
 const result=await recognizeOptimized(window.corpusWorker,source);
 const parsed=mergeOCRFields(interpretDoc(result.data.text),(result.alternatives||[]).map(interpretDoc));
 return {kind:parsed.meta.kind,amount:parsed.amount||0,text:result.data.text,confidence:result.data.confidence,observed:parsed.meta.observedAmounts};
}"""


class ImageCorpus(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=TestServer(('127.0.0.1',0),functools.partial(TestHandler,directory=str(ROOT)))
        threading.Thread(target=cls.server.serve_forever,daemon=True).start()
        cls.playwright=sync_playwright().start()
        cls.browser=cls.playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        cls.ctx=cls.browser.new_context()
        cls.page=cls.ctx.new_page()
        cls.page.goto(f'http://127.0.0.1:{cls.server.server_port}/')
        cls.page.wait_for_function('!!navigator.serviceWorker.controller',timeout=45000)
        cls.ctx.set_offline(True)
        cls.page.evaluate("""async ()=>{
         const T=await loadOCR();
         window.corpusWorker=await T.createWorker('deu+eng',1,{
          workerPath:new URL('./vendor/ocr/worker.min.js',location.href).href,
          corePath:new URL('./vendor/ocr/',location.href).href,
          langPath:new URL('./vendor/ocr/',location.href).href
         });
        }""")

    @classmethod
    def tearDownClass(cls):
        cls.page.evaluate('corpusWorker.terminate()')
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()


def make_case(index,fixture):
    label,body,kind,amount,*observations=fixture
    def check(self):
        result=self.page.evaluate(DRAW,[label,body,index])
        self.assertEqual((result['kind'],result['amount']),(kind,amount),result)
        if observations:
            self.assertEqual(result['observed'],observations[0],result)
    return check


for idx, fixture in enumerate(FIXTURES,1):
    setattr(ImageCorpus,f'test_{idx:02d}_{fixture[0]}'.replace(' ','_'),make_case(idx,fixture))


if __name__=='__main__':
    unittest.main(verbosity=2)
