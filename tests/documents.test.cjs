const assert=require('node:assert/strict');
const {test}=require('node:test');
const {interpretDoc,extractDoc,textQuality,mergeOCRFields,normalizeOCRText,contractReference}=require('../documents.js');

const heading='Nordhang Werkstatt GmbH\nRechnung Nr. RR-41029\nRechnungsdatum: 31.01.2025\n';
const invoice=(line)=>interpretDoc(heading+line);

for(const [label,line,expected] of [
 ['explicit payable','Zu zahlender Betrag 84,16 EUR',8416],
 ['payment total','Zahlbetrag: 1.234,56 EUR',123456],
 ['outstanding balance','Offener Betrag 25,00',2500],
 ['short payable','Zu zahlen 10,04',1004],
 ['patient contribution','Eigenanteil 28,02 EUR',2802],
 ['back payment','Nachzahlungsbetrag 16,51',1651],
 ['gross invoice total','Rechnungsbetrag brutto: 29,72 EUR',2972],
 ['gross document total','Gesamtbetrag brutto: 901,28',90128],
 ['final amount','Endbetrag: 4,02',402],
 ['gross compensation','Bruttoentgelt 10,03',1003],
 ['gross amount','Bruttobetrag 7,30',730],
 ['gross sum','Summe brutto 6,01',601],
 ['gross grouped total','Gesamt brutto 8.400,26 EUR',840026],
 ['single cent','Gesamtpreis 0,01 EUR',1],
 ['English balance due','Balance due: 1,099.08 EUR',109908],
 ['English total','Grand total: 14.55',1455],
 ['English invoice total','Invoice total 1 199.88',119988],
 ['English VAT inclusive','Total incl. VAT 25.40',2540],
 ['plain English payable','Amount due EUR 41.13',4113],
 ['tab separation','Gesamtbetrag\t18,39',1839],
 ['thin grouping space','Gesamtbetrag 12\u202f345,90',1234590],
 ['Swiss grouping without foreign currency','Rechnungsbetrag 1’234,56 EUR',123456],
 ['full width numbers','Rechnungsbetrag １２,５０ EUR',1250],
 ['currency before value','Gesamtbetrag EUR 23,10',2310],
 ['line break after label','Gesamtbetrag:\n28,17 EUR',2817],
 ['hyphenated total label','Gesamt-\nbetrag: 12,25',1225],
 ['do not use tax percentage','Gesamtbetrag 19,00% und keine Summe',0],
 ['no decimals on service number','Gesamtbetrag 12591',0],
 ['mismatched two gross totals','Gesamtbetrag 41,00 EUR\nBruttobetrag 91,00 EUR',0],
 ['grand total and net are not contradictory','Gesamtbetrag 119,00 EUR\nNettobetrag 100,00\nUmsatzsteuer 19,00',11900],
 ['repeat of same gross total','Gesamtbetrag: 49,00\nRechnungsbetrag: 49,00',4900],
 ['three decimal places rejected','Gesamtbetrag 12,345',0],
 ['short fraction rejected','Gesamtbetrag 12,3',0],
 ['oversized amount rejected','Gesamtbetrag 99999999999999999999,00 EUR',0],
 ['USD suffix','Gesamtbetrag 99,50 USD',0],
 ['US dollar prefix','Gesamtbetrag $99,50',0],
 ['Swiss francs','Bruttobetrag 99,50 CHF',0],
 ['pound symbol','Zahlbetrag £99,50',0],
 ['Canadian dollars','Invoice total 99.50 CAD',0],
 ['yen suffix','Invoice total 99.50 JPY',0],
 ['mixed labeled currencies','Gesamtbetrag 99,50 EUR\nNettobetrag 92.50 USD',0],
 ['foreign currency in unrelated narrative','Gesamtbetrag 81,00 EUR\nVielen Dank aus der USD Projektgruppe.',8100],
])test('Rechnungsformat: '+label,()=>assert.equal(invoice(line).amount,expected));

for(const [label,line,expected] of [
 ['invoice date dot','Rechnungsdatum: 01.02.2025','2025-02-01'],
 ['invoice date ISO','Invoice date: 2025-12-31','2025-12-31'],
 ['German issue date slashes','Ausstellungsdatum 7/8/2025','2025-08-07'],
 ['receipt date label','Belegdatum 31.05.2024','2024-05-31'],
 ['leap day','Datum: 29.02.2024','2024-02-29'],
 ['bad leap day','Rechnungsdatum: 29.02.2025',''],
 ['bad month','Belegdatum 20.13.2025',''],
 ['numeric day zero','Datum: 00.02.2025',''],
 ['German month name','Datum 9. März 2025','2025-03-09'],
 ['month name invalid day','Datum 31. Juni 2025',''],
 ['German letter location','Musterstadt, 2. 4. 2025','2025-04-02'],
 ['yearless date not inferred','Rechnungsdatum 02.03.',''],
])test('Dokumentdatum: '+label,()=>{
 const text='Muster GmbH\nRechnung für erbrachte Dienstleistungen\n'+line+'\nGesamtbetrag 50,00 EUR';
 assert.equal(interpretDoc(text).date,expected);
});

for(const [label,line,expected] of [
 ['number abbreviation','Rechnung Nr. RS-77551','RS-77551'],
 ['invoice slash','Invoice no. AB/19493','AB/19493'],
 ['OCR bookended spaces','Rechnungsnummer RG - 32118','RG-32118'],
 ['number separated by hyphenation','Rechnungs-\nnummer KA-20019','KA-20019'],
 ['OCR rn instead of m','Rechnungsnurnmer ST-88002','ST-88002'],
 ['numeric reference','Rechnungsnummer 83918','83918'],
 ['multiple separator types','Rechnung Nr. S-17/4_9','S-17/4_9'],
 ['alphabetical word is not a number','Rechnungsnummer UNBEKANNT',''],
 ['blank number does not choose total','Rechnungsnummer:\nRechnungsbetrag: 23,00',''],
])test('Rechnungsreferenz: '+label,()=>{
 const result=interpretDoc('Muster Dienstleistungen GmbH\n'+line+'\nRechnungsdatum: 01.02.2025\nGesamtbetrag 57,69 EUR');
 assert.equal(result.number,expected);
});

for(const [label,body,kind,amount] of [
 ['refund positive','Rückerstattung\nErstattungsbetrag 12,35 EUR','Gutschrift / Erstattung',1235],
 ['credit negative','Gutschrift\nGutschriftbetrag -8,12 EUR','Gutschrift / Erstattung',812],
 ['credit Unicode minus','Gutschrift\nGutschriftsbetrag −1.835,60 EUR','Gutschrift / Erstattung',183560],
 ['English credit','Credit note\nCredit total 19.00 EUR','Gutschrift / Erstattung',1900],
 ['English refund','Refund amount EUR 4.15','Gutschrift / Erstattung',415],
 ['foreign currency refund','Gutschrift\nGutschriftbetrag 4,15 USD','Gutschrift / Erstattung',0],
 ['credit conflict','Gutschrift\nErstattungsbetrag 4,15\nGutschriftbetrag 8,30','Gutschrift / Erstattung',0],
 ['contract vocabulary wins for policy','Versicherungsschein\nVersicherungsnummer 410592833','Vertrag / Vertragsänderung',0],
 ['rental signature page','Mietvertrag über eine Wohnung\nVermieter und Mieter unterschreiben die Bedingungen.','Vertrag / Vertragsänderung',0],
 ['financing agreement','Darlehensvertrag für die Finanzierung mit monatlichen Raten','Vertrag / Vertragsänderung',0],
 ['bank statement','Kontoauszug\nAlter Saldo und neuer Saldo der Geschäftsstelle','Kontoauszug',0],
 ['not a payment request','Steuerbescheid für das laufende Kalenderjahr\nBegründung und Erläuterungen','Steuerbescheid',0],
 ['payroll','Entgeltabrechnung über das regelmäßige Monatsgehalt','Gehaltsabrechnung',0],
 ['cancellation confirmation','Bestätigung Ihrer Kündigung. Ihr Vertrag endet wirksam.','Kündigung / Vertragsende',0],
 ['cancellation pending','Ihre Kündigung erhalten. Wir prüfen die weitere Bearbeitung.','Kündigungseingang',0],
 ['generic notice','Anbei finden Sie Ihre Daten zur weiteren Verwendung.','Allgemeines Schreiben',0],
 ['card receipt payment','Kassenbon vom 04.03.2025\nSumme 4,48 EUR\nGirocard 4,48 EUR','Kassenbon',448],
 ['receipt amount disagreement','Kassenbon über den Einkauf\nSumme 4,48 EUR\nBarzahlung 8,99 EUR','Kassenbon',0],
 ['receipt without cash evidence','Kassenbeleg und Warenübersicht\nGesamtbetrag 7,08 EUR','Kassenbon',708],
])test('Dokumenttyp: '+label,()=>{
 const r=interpretDoc('Muster Unterlagen GmbH\nAblage der Unterlagen für das Geschäftsjahr\n'+body);
 assert.equal(r.meta.kind,kind);assert.equal(r.amount,amount);
});

for(const [label,value,expectation] of [
 ['several meaningful words','Rechnung für die erledigten Arbeiten',true],
 ['multilingual text','Invoice for completed repair order',true],
 ['numeric only','1258 66145 503826 42,15',false],
 ['ASCII noise','I l I x W a 123',false],
 ['only one long token','Monatsabrechnungsschlussbetrag',false],
 ['Latin OCR gibberish lacks vowels','HJJKK NMMM QQQQ SZZZ',false],
])test('OCR-Textqualität: '+label,()=>assert.equal(textQuality(value),expectation));

for(const [label,text,normalized] of [
 ['soft hyphen','Gesamt\u00adbetrag','Gesamtbetrag'],
 ['separated label CRLF','Rechnungs-\r\n nummer','Rechnungsnummer'],
 ['currency NFKC','Preis １２,５３','Preis 12,53'],
 ['do not join unrelated word','Wohn-\nhaus','Wohn-\nhaus'],
])test('OCR-Normalisierung: '+label,()=>assert.equal(normalizeOCRText(text),normalized));

test('Bruttobetrag erfindet keine Steuer bei fehlender Steuerzeile',()=>{
 const r=invoice('Gesamtbetrag 119,00\nNettobetrag 100,00');
 assert.equal(r.net,10000);assert.equal(r.tax,0);
});
test('Nachweis mit klarer Steuerbefreiung liefert den Nettobetrag',()=>{
 const r=invoice('Gesamtbetrag 80,00\nKleinunternehmer nach § 19 UStG');
 assert.equal(r.net,8000);assert.equal(r.exempt,true);
});
test('Widersprüchliche Steuerwerte werden im Feldkonsens entfernt',()=>{
 const result=mergeOCRFields({meta:{kind:'Rechnung'},amount:1000,net:950,tax:96},[]);
 assert.equal(result.meta.evidence.tax,'Summe widersprüchlich');
 assert.equal(result.tax,undefined);
});
test('Vertragsreferenz übernimmt getrennt gesetzte Policennummer',()=>{
 assert.equal(contractReference('Policennummer:\n121017829'),'121017829');
});
test('Zahlungsziel in Tagen berücksichtigt Monatswechsel',()=>{
 const r=invoice('Gesamtbetrag 40,00 EUR\nZahlbar innerhalb 14 Tagen');
 assert.equal(r.due,'2025-02-14');
});
test('Explizite Fälligkeit hat Vorrang vor Berechnung',()=>{
 const r=invoice('Gesamtbetrag 40,00 EUR\nZahlbar bis 20.02.2025\nZahlbar innerhalb 14 Tagen');
 assert.equal(r.due,'2025-02-20');
});
