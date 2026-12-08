const assert=require('node:assert/strict');
const {test}=require('node:test');
const {interpretDoc}=require('../documents.js');
require('../document-links.js');
const {proposals,duplicates,pageVariants}=FinanceHubDocumentLinks;
const brook={id:'p1',name:'Grüner Hof'};
const lake={id:'p2',name:'Blauer See'};
const car={id:'v1',plate:'AB-CD 193'};
const motorbike={id:'v2',plate:'IN-K 192'};
const policy={id:'c1',ref:'PS-770001',property:'p1',vehicle:'v1'};
const context={properties:[brook,lake],vehicles:[car,motorbike],contracts:[policy]};
const matches=(text,meta={},known=context)=>proposals(text,{meta},known);
const noise='Beispielbogen für die Abrechnung mit Anschrift Lager Süd und separatem Abschnitt für die Prüfung aller enthaltenen Positionen';
const invoice={vendor:'Muster Elektro',number:'BE-962',date:'2028-07-12',amount:12000,meta:{kind:'Rechnung'}};
const current={id:'current',hash:'abc',invoice,text:noise};
const old={...current,id:'old',name:'Fiktives Original'};
const settlement='Leistungsabrechnung\nVersicherung Fiktiv\nVersicherungsleistung: 535,15 EUR';

for(const [name,input,meta,want] of [
 ['Namen mit Umlaut im Volltext','Objekt: Gruner Hof.',{}, {property:brook}],
 ['Zeilenumbruch im Objektnamen','Fiktiv\nGrüner\nHof',{}, {property:brook}],
 ['Name mit nachfolgendem Suffix ist kein Treffer','Grüner Hofgarten',{}, {}],
 ['Name mit angehängter Kennziffer ist kein Treffer','Grüner Hof11',{}, {}],
 ['gleiches Kennzeichen mit anderem Trennzeichen','',{plate:'ab cd-193'}, {vehicle:car}],
 ['Kennzeichen mit anderer letzter Ziffer','',{plate:'AB-CD 19'}, {}],
 ['Kennzeichen ohne Belegfeld','AB-CD 193',{}, {}],
 ['eindeutiger Vertragsverweis mit registrierten Verbindungen','',{contractRef:'ps 770001'}, {contract:policy,property:brook,vehicle:car}],
 ['Vertragsnummer als Teil einer anderen Nummer','',{contractRef:'PS-7700019'}, {}],
 ['Material ohne erkennbare Felder','Rechnung ohne Objekt- und Referenzangabe',{}, {}],
])test('Dokumentzuordnung '+name,()=>assert.deepEqual(matches(input,meta),{result:want,ambiguous:[]}));

test('Einfache generische Objektbezeichnung erzeugt keine Zuordnung',()=>{
 const found=matches('Zahlung für Immobilienhaus',{}, {...context,properties:[{id:'p',name:'Immobilienhaus'}]});
 assert.deepEqual(found.result,{});
});
test('Zwei verschiedene Objekte erzeugen keine Vorauswahl',()=>{
 assert.deepEqual(matches('Von Grüner Hof an Blauer See'),{result:{},ambiguous:['property']});
});
test('Widerspruch zwischen Vertrag und erkanntem Objekt lässt Objekt offen',()=>{
 assert.deepEqual(matches('Blauer See',{contractRef:policy.ref}),{result:{contract:policy,vehicle:car},ambiguous:['property']});
});
test('Widerspruch zwischen Vertragsfahrzeug und Belegkennzeichen lässt Fahrzeug offen',()=>{
 assert.deepEqual(matches('',{contractRef:policy.ref,plate:motorbike.plate}),{result:{contract:policy,property:brook},ambiguous:['vehicle']});
});
test('Doppelt erfasste Vertragsnummer propagiert keine Objektdaten',()=>{
 const found=matches('',{contractRef:policy.ref},{...context,contracts:[policy,{...policy,id:'c2'}]});
 assert.deepEqual(found,{result:{},ambiguous:['contract']});
});
test('Direkte und abgeleitete Objektzuordnung auf dasselbe Objekt bleiben eindeutig',()=>{
 const found=matches('Grüner Hof',{contractRef:policy.ref,plate:car.plate});
 assert.deepEqual(found.result,{contract:policy,property:brook,vehicle:car});
 assert.deepEqual(found.ambiguous,[]);
});
test('Zwei explizite Verträge erzeugen trotz gleicher Firma keine Auswahl',()=>{
 const second={...policy,ref:'PS-900012',id:'c2'};
 const source=interpretDoc('Versicherung Fiktiv\nPolice\nVersicherungsnummer PS-770001\nVertragsnummer PS-900012');
 assert.equal(source.meta.contractRef,undefined);
 assert.ok(source.meta.warnings.some(w=>w.includes('Mehrere Vertragsreferenzen')));
 assert.deepEqual(proposals('',source,{...context,contracts:[policy,second]}).result,{});
});
test('Auf Folgezeile stehende alphanumerische Vertragsnummer ist lesbar',()=>{
 const parsed=interpretDoc('Versicherung Fiktiv\nVertragsnummer:\nPS-770001\nGuten Tag');
 assert.equal(parsed.meta.contractRef,policy.ref);
 assert.equal(proposals('',parsed,context).result.contract,policy);
});
test('Nicht beschriftete Kundennummer und Datum ersetzen keine Vertragsnummer',()=>{
 const a=interpretDoc('Versicherung Fiktiv\nVertragsnummer:\nKundennummer: 770001');
 const b=interpretDoc('Versicherung Fiktiv\nVertragsnummer: 2028-02-13');
 assert.equal(a.meta.contractRef,undefined);
 assert.equal(b.meta.contractRef,undefined);
});
test('Zwei ausdrücklich beschriftete Kennzeichen werden nicht zugeordnet',()=>{
 const parsed=interpretDoc('Rechnung\nWerkstatt Fiktiv\nKennzeichen: AB-CD 193\nKennzeichen: IN-K 192\nGesamtbetrag 50,00 EUR');
 assert.equal(parsed.meta.plate,undefined);
 assert.deepEqual(proposals('',parsed,context).result,{});
});
test('Auch ein Versicherungsbescheid kann ein ausdrücklich bezeichnetes Fahrzeug identifizieren',()=>{
 const parsed=interpretDoc(settlement+'\nKennzeichen: AB-CD 193');
 assert.equal(proposals('',parsed,context).result.vehicle,car);
});
test('Explizite Versicherungsleistung dient als Nachweis ohne automatisch zahlbare Rechnung',()=>{
 const d=interpretDoc(settlement);
 assert.equal(d.meta.kind,'Versicherungsleistung');
 assert.equal(d.meta.observedAmounts.benefit,53515);
 assert.equal(d.amount,0);
 assert.equal(d.isInvoice,false);
});
test('Beitragsabrechnung mit Auszahlungsvermerk bleibt beitragsbezogen',()=>{
 const d=interpretDoc('Versicherung Fiktiv\nBeitragsrechnung\nRechnungsnummer NR-991\nRechnungsbetrag: 125,00 EUR\nVersicherungsleistung: 23,00 EUR');
 assert.notEqual(d.meta.kind,'Versicherungsleistung');
});
test('Zwei widersprüchliche Versicherungsleistungen bleiben offen',()=>{
 const d=interpretDoc(settlement+'\nAuszahlungsbetrag: 500,00 EUR');
 assert.equal(d.meta.observedAmounts.benefit,undefined);
 assert.ok(d.meta.warnings.some(w=>w.includes('Widersprüchliche Angaben')));
});
test('Steuerbescheid speichert festgesetzte Steuer und ausdrückliche Nachzahlung getrennt',()=>{
 const d=interpretDoc('Einkommensteuerbescheid\nFinanzamt Fiktiv\nFestgesetzte Einkommensteuer: 1.234,56 EUR\nNachzahlung: 100,02 EUR');
 assert.deepEqual(d.meta.observedAmounts,{assessedTax:123456,taxDue:10002});
 assert.equal(d.meta.kind,'Steuerbescheid');
 assert.equal(d.isInvoice,false);
 assert.equal(d.amount,0);
});
test('Steuererstattung mit konsistentem Betrag unabhängig vom Schreibstil',()=>{
 const d=interpretDoc('Steuerbescheid\nFinanzamt Fiktiv\nSteuererstattung: EUR 1 257,26\nErstattungsbetrag 1.257,26 €');
 assert.deepEqual(d.meta.observedAmounts,{taxRefund:125726});
});
test('Beliebiger Betrag im Steuerbescheid bleibt ohne Zuordnung',()=>{
 const d=interpretDoc('Steuerbescheid\nFinanzamt Fiktiv\nKennziffer 22,90 EUR\nVorauszahlungen 2028: 90,10 EUR');
 assert.deepEqual(d.meta.observedAmounts,{});
});
test('Nicht als Euro lesbarer Leistungsbetrag wird nicht als Euro übernommen',()=>{
 const d=interpretDoc('Leistungsbescheid\nVersicherung Fiktiv\nAuszahlungsbetrag: 500,00 CHF');
 assert.deepEqual(d.meta.observedAmounts,{});
 assert.equal(d.amount,0);
});

for(const [name,first,second,reason] of [
 ['identischer Dateihash',current,{...old,text:'anderer Lesetext',invoice:{meta:{kind:'Vertrag'}}},'identische Datei'],
 ['normalisierte Belegnummer und Aussteller',{...current,hash:'different',text:''},{...old,invoice:{...invoice,number:'be 962'}},'übereinstimmender Aussteller und Belegnummer'],
 ['abweichende Belegnummern trotz gleichem Betrag',{...current,hash:'different',text:noise+' Auszug'},{...old,invoice:{...invoice,number:'BE-963'}},null],
 ['gleiche Nummer bei fremdem Aussteller',{...current,hash:'different',text:''},{...old,invoice:{...invoice,vendor:'Fiktiv Bau'}},null],
 ['derselbe Text ungeachtet Testlayout und Zeilenumbrüchen',{...current,hash:'different',invoice:{},text:noise.toUpperCase().replaceAll(' ','\n')},{...old,invoice:{}},'übereinstimmender Volltext'],
 ['sehr kurzer Standardtext',{...current,hash:'different',invoice:{},text:'Muster AG'},{...old,invoice:{},text:'Muster AG'},null],
 ['gleiche Vorlage ohne lesbare Nummer',{...current,hash:'different',invoice:{...invoice,number:''},text:noise+' 1'},old,'ähnliche Vorlage, Datum und Betrag'],
 ['alter Beleg ohne lesbare Nummer mit verändertem Betrag',{...current,hash:'different',text:noise+' 1'},{...old,invoice:{...invoice,number:'',amount:12100}},null],
 ['alter Beleg ohne lesbare Nummer mit geändertem Tag',{...current,hash:'different',text:noise+' 1'},{...old,invoice:{...invoice,number:'',date:'2028-06-12'}},null],
 ['gleicher Text aus einem anderen Dokumenttyp',{...current,hash:'different',invoice:{meta:{kind:'Vertrag'}}},old,null],
 ['eigener Archivdatensatz',current,{...old,id:current.id},null],
 ['Rechnung gegenüber Gutschrift gleicher Nummer',{...current,hash:'different'},{...old,invoice:{...invoice,meta:{kind:'Gutschrift / Erstattung'}}},null],
])test('Dublettensuche '+name,()=>{
 assert.deepEqual(duplicates(first,[second]),reason?[{id:'old',name:old.name,reason}]:[]);
});
test('Duplikate zeigen zwei unterschiedliche Archivfunde mit ihrem Beleggrund',()=>{
 const both=duplicates(current,[old,{...old,id:'other',hash:'other',name:'Zweites Original'}]);
 assert.deepEqual(both.map(x=>[x.id,x.reason]),[['old','identische Datei'],['other','übereinstimmender Aussteller und Belegnummer']]);
});

test('Mehrseitige Alternativen bilden ganze Dokumente in Seitenreihenfolge',()=>{
 assert.deepEqual(pageVariants(['Kopf','Betrag','Anhang'],[['Kopf A'],['Betrag A','Betrag B'],[]]),[
  'Kopf A\n\nBetrag A\n\nAnhang','Kopf\n\nBetrag B\n\nAnhang',
 ]);
});
test('OCR-Alternativen wiederholen identische Volltexte nicht',()=>{
 assert.deepEqual(pageVariants(['A','B'],[['A','X','X'],['B','B','B']]),['X\n\nB']);
});
test('OCR begrenzt weitere Dokumentdurchgänge',()=>{
 assert.deepEqual(pageVariants(['A'],[['B','C','D','E']],2),['B','C']);
});
test('Unveränderte Dokumentseiten erzeugen keine zusätzliche Quelle',()=>{
 assert.deepEqual(pageVariants(['A','B'],[[],['B']]),[]);
});
