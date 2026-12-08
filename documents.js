'use strict';

const formatEvidenceMoney=value=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(value/100);

function validDate(y,m,d){let x=new Date(Date.UTC(+y,+m-1,+d));return x.getUTCFullYear()===+y&&x.getUTCMonth()===+m-1&&x.getUTCDate()===+d?x.toISOString().slice(0,10):''}
function findDue(t,date){let flat=t.replace(/\s+/g,' '),pat='(\\d{1,2})\\s*[. /-]\\s*(\\d{1,2})\\s*[. /-]\\s*(\\d{4})';let m=flat.match(new RegExp('(?:fällig(?:keit)?(?: am| bis)?|zahlbar(?: bis| am)?|zahlungsziel|zahlung(?: bis)?|zu zahlen bis)\\s*:?\\s*(?:zum\\s+)?'+pat,'i'))||flat.match(new RegExp('(?:bitte\\s+zahlen|überweisen\\s+sie|rechnungsbetrag)[^.!?]{0,240}?\\bbis\\s*(?:zum\\s+)?'+pat,'i'))||flat.match(new RegExp('\\bbis zum\\s+'+pat,'i'));if(m)return validDate(m[3],m[2],m[1]);let n=flat.match(/(?:zahlungsziel\s*:?|zahlbar innerhalb von|innerhalb von)\s*(\d{1,3})\s*tagen?/i);if(n&&date){let x=new Date(date+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+Number(n[1]));return x.toISOString().slice(0,10)}return ''}
function extractDoc(t){

 t=t.normalize('NFKC').replace(/\r/g,'').replace(/[\u00a0\u202f]/g,' ');t=t.split(/\n\s*Erläuterungen zu der Musterrechnung/i)[0];let flat=t.replace(/\s+/g,' '),lines=t.split('\n').map(x=>x.trim()).filter(Boolean);
 let category=/zahnarzt|zahnmedizin|\bGOZ\b/i.test(t)?'Zahnarzt':/arztrechnung|arztpraxis|\bGOÄ\b/i.test(t)?'Gesundheit':/kfz[- ]versicherung/i.test(t)?'Kfz-Versicherungen':/stadtwerke|stromrechnung|stromlieferung|gaslieferung|energieversorgung/i.test(t)?'Strom & Energie':/gartenpflege|rasen gemäht|unkraut|gartenbau/i.test(t)?'Gartenpflege':/autoreparatur|werkstatt|fahrzeug|ersatzteile|tankstelle/i.test(t)?'Auto':/versicherung/i.test(t)?'Versicherungen':/mobilfunk|telekommunikation|internetanschluss/i.test(t)?'Telefon & Internet':/handwerker|sanitär|elektroinstallation|malerarbeiten/i.test(t)?'Handwerker':/supermarkt|lebensmittel|marktstand/i.test(t)?'Lebensmittel':/mietvertrag|mietzahlung/i.test(t)?'Immobilien':/rechnung|invoice/i.test(t)?'Rechnungen':'Sonstiges';
 let money='(?:[€$]\\s*|EUR\\s*)?([0-9]+(?:[., \\u2019][0-9]{3})*[.,][0-9]{2})(?![0-9%])', cents=x=>{let k=x.search(/[.,][0-9]{2}$/);return k<0?0:Number(x.slice(0,k).replace(/[^0-9]/g,''))*100+Number(x.slice(k+1))};
 let read=labels=>{for(let label of labels){let re=new RegExp('(?:^|[^\\p{L}])(?:'+label+')\\s*[:=]?\\s*'+money,'giu'),ms=[...t.matchAll(re)];if(ms.length)return cents(ms.at(-1)[1])}return 0};
 let amount=read(['zu zahlender betrag|zahlbetrag|amount due|balance due|offener betrag|zu zahlen|eigenanteil|nachzahlungsbetrag','rechnungsbetrag(?: brutto)?|gesamtbetrag(?: brutto)?|endbetrag|bruttoentgelt|bruttobetrag|grand total|invoice total','gesamt brutto|summe brutto|total incl\\.? vat|honorar gesamt|gesamtpreis|end summe','(?:^|\\n)\\s*(?:summe|total|gesamt)']);
 let net=read(['nettobetrag|betrag netto|nettoentgelt|nettosumme|net total|subtotal|zwischensumme','netto']),tax=read(['umsatzsteuer(?:\\s*\\(?\\d+(?:[.,]\\d+)?\\s*%\\)?)?|mehrwertsteuer(?:\\s*\\d+\\s*%)?|mwst\\.?(?:\\s*\\d+\\s*%)?|vat(?:\\s*\\d+\\s*%)?']);
 let exempt=/kleinunternehmer|§\s*19\s*(?:abs\.?\s*1\s*)?ustg|umsatzsteuer\s+nicht\s+berechnet|no vat charged/i.test(t);if(exempt&&amount){net=amount;tax=0}
 let date='';t=t.replace(/((?:rechnungsdatum|ausstellungsdatum|belegdatum|datum)\s*:)\s*[I|l]+\s*(?=\d)/gi,'$1 ');const dp='(\\d{1,2})\\s*[./]\\s*(\\d{1,2})\\s*[./]\\s*(\\d{4})';for(let label of ['rechnungsdatum|invoice date|ausstellungsdatum|belegdatum','(?:^|\\n)\\s*datum']){let d=t.match(new RegExp('(?:'+label+')\\s*:?\\s*'+dp,'i'));if(d){date=validDate(d[3],d[2],d[1]);if(date)break}d=t.match(new RegExp('(?:'+label+')\\s*:?\\s*(\\d{4})-(\\d{2})-(\\d{2})','i'));if(d){date=validDate(d[1],d[2],d[3]);if(date)break}}
 let number='';t=t.replace(/(rechnung\s*(?:nr\.?|nummer)\s*[:#]?\s*)(\d{2})[ \t]+(\d{2})(?=\s*[-/]\s*\d)/gi,'$1$2$3');let nm=t.match(/(?:rechnungsnummer|rechnung\s*(?:nr\.?|nummer)|invoice\s*(?:no\.?|number|#)|belegnummer)\s*[:#]?\s*([A-Z0-9]+(?:\s*[-./_]\s*[A-Z0-9]+)*)/i);if(nm){let v=nm[1].replace(/\s+/g,'');if(/\d/.test(v))number=v}
 let vendor='';let address=lines.slice(0,20).map(l=>l.match(/^([\p{L}][\p{L} .’'-]{2,70})\s*\|\s*[^|]*\d[^|]*\|\s*\d{5}\b/u)).find(Boolean);if(address)vendor=address[1].trim();let explicit=t.match(/(?:^|\n)\s*(?:aussteller|lieferant|supplier|vendor)\s*:\s*([^\n]+)/i);if(explicit)vendor=explicit[1].trim();if(!vendor){let candidates=lines.slice(0,40).map(l=>l.split(/\s+[|·]\s+/)[0].trim()).filter(l=>/\b(?:GmbH|AG|KG|UG|e\.K\.|Ltd\.?|Inc\.?|Stadtwerke)\b/i.test(l)&&l.length<100&&!/^[^\p{L}]+/u.test(l));vendor=candidates[0]||''}if(!vendor)vendor=flat.match(/mit freundlichen grüßen\s+([A-ZÄÖÜ][a-zäöüß-]+\s+[A-ZÄÖÜ][a-zäöüß-]+)/)?.[1]||'';
 let days=Number(flat.match(/(?:innerhalb von|zahlungsziel\s*:?|zahlbar innerhalb|within|net)\s*(\d{1,3})\s*(?:tagen?|days)/i)?.[1]||0);let due=findDue(t,date);if(!due&&date&&days){let x=new Date(date+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+days);due=x.toISOString().slice(0,10)}
 let insurance=/beitragsrechnung|jahresbeitrag|versicherungsbeitrag/i.test(t)&&/versicherung/i.test(t);
 let nonExpense=/gehaltsabrechnung|entgeltabrechnung|lohnabrechnung|gutschrift|erstattungsbescheid|steuererstattung/i.test(t);
 let months=['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'];
 function anyDate(v){let m=v.match(/(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})/);if(m)return validDate(m[3],m[2],m[1]);m=v.match(/(\d{1,2})\.\s*(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(\d{4})/i);return m?validDate(m[3],months.indexOf(m[2].toLowerCase())+1,m[1]):''}
 if(!date){let m=t.match(/(?:^|\n)[^\n]{0,80}[\p{L}],\s*(\d{1,2}\.\s*\d{1,2}\.\s*\d{4})/u);if(m)date=anyDate(m[1]);}
 if(!due){let m=flat.match(/(?:abbuchung|buchen|eingezogen|lastschrift|zahlbar bis|fällig am)[^€]{0,150}?(\d{1,2}\.\s*(?:\d{1,2}\.|[\p{L}]+)\s*\d{4})/iu);if(m)due=anyDate(m[1]);}
 if(!due&&date&&days){let x=new Date(date+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+days);due=x.toISOString().slice(0,10)}
 if(insurance){if(!amount){let m=flat.match(/(?:jährlich fällige beitrag|jahresbeitrag|versicherungsbeitrag)[^€]{0,100}?(\d+[.,]\d{2})\s*(?:Euro|€)/i);if(m)amount=cents(m[1]);}if(!number){let m=flat.match(/(?:kfz[- ]versicherung|versicherungsschein|versicherungsnummer|vertragsnummer)\s*(?:nr\.?\s*)?:?\s*([A-Z0-9-]{5,})/i);if(m)number=m[1];}if(!vendor||! /versicherung/i.test(vendor)){let m=t.match(/([\p{L}][\p{L} &.-]{2,65}Versicherungs[- ]AG)/iu);if(m)vendor=m[1].trim().replace(/^.*UstG\.\s*/i,'');}}
 if(!vendor){let m=lines.slice(0,12).find(l=>/^(?:zahnarztpraxis|arztpraxis|praxis|kanzlei|autohaus)\s+\S/i.test(l));if(m)vendor=m;}
 if(/umsatzsteuerfrei|umsatzsteuerbefreit/i.test(t)){exempt=true;tax=0;if(!insurance&&amount)net=amount;}
 let insuranceTax=insurance?read(['versicherungsteuer(?: von)?|versicherungssteuer(?: von)?']):0;
 let interval=/jährlich|jahresbeitrag/i.test(t)?'jährlich':/monatlich|monatsbeitrag/i.test(t)?'monatlich':/vierteljährlich/i.test(t)?'vierteljährlich':'';
 let method=/lastschrift|von ihrem konto ab|abbuchung/i.test(flat)?'Lastschrift':/überweisen|überweisung/i.test(flat)?'Überweisung':'';
 return {category,amount,net,tax,date,vendor:vendor.trim(),number,due,days,exempt,isInvoice:!nonExpense&&(insurance||/rechnung|invoice|zahlbetrag|kassenbon/i.test(t)),insurance,insuranceTax,interval,method,nonExpense};}

function contractReference(t){let lines=t.split(/\r?\n/);for(let i=0;i<lines.length;i++){let m=lines[i].match(/(?:versicherungsschein[- ]nummer|versicherungsnummer|vertragsnummer|vertrags[- ]nr\.?|policennummer)\s*[:;]?\s*(.*)/i);if(!m)continue;for(let v of [m[1],lines[i+1]||'',lines[i+2]||'']){let a=v.match(/(?:\d{2,5}\s*\/\s*)?\d[\d A-Z/-]{3,35}\d/);if(a&&a[0].replace(/\D/g,'').length>=5&&!/\d{2}\.\d{2}\.\d{4}/.test(a[0]))return a[0].trim()}}return ''}
function interpretLegacy(t){let z=extractDoc(t),f=t.replace(/\s+/g,' '),contract=/versicherungsschein|beitragsdynamik|mietvertrag|darlehensvertrag|kreditvertrag|vertragsänderung/i.test(t)&&!/beitragsrechnung|rechnungsbetrag|zahlungsaufforderung/i.test(t);let kind=contract?'Vertrag / Vertragsänderung':/gehaltsabrechnung|entgeltabrechnung|lohnabrechnung/i.test(t)?'Gehaltsabrechnung':/gutschrift|erstattungsbescheid/i.test(t)?'Gutschrift / Erstattung':/steuerbescheid/i.test(t)?'Steuerbescheid':/kontoauszug/i.test(t)?'Kontoauszug':z.isInvoice?'Rechnung':'Allgemeines Schreiben';let meta={kind};if(contract){let money=v=>Math.round(Number(v.replace(/\./g,'').replace(',','.'))*100),get=(r)=>{let m=f.match(r);return m?money(m[1]):0},dateOf=v=>{let m=v?.match(/(\d{1,2})\.\s*(\d{1,2}|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\.?\s*(\d{4})/i);return m?validDate(m[3],/^\d+$/.test(m[2])?+m[2]:['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'].indexOf(m[2].toLowerCase())+1,m[1]):''};let company=t.match(/([\p{L}][\p{L}-]+(?:\s+[\p{L}-]+){0,3}\s+(?:Lebensversicherung|Versicherung|Versicherungs-AG)\s*(?:AG)?)/u);let legal=t.match(/([\p{L}-]+\s+Lebensversicherung\s+AG)/u);let ref=f.match(/(?:versicherungsschein[- ]nummer|versicherungsnummer)\s*[:;]?\s*((?:\d+\s*\/\s*)?\d[\d A-Z]{5,35}?)(?=\s+(?:Hamburg|Stuttgart|ADNR|Seite|[A-ZÄÖÜ][a-zäöü]+,)|$)/i);let effective=dateOf(f.match(/(?:gilt ab dem|gültig ab|wirksam ab)\s+([^;]{0,30})/i)?.[1]);let deadline=dateOf(f.match(/bis zum\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+widersprechen/i)?.[1]);let payable=get(/(?:ergibt sich ein monatlicher Beitrag in Höhe von|monatlicher Zahlbeitrag|zu zahlender monatlicher Beitrag)\s+([\d.]+,\d{2})/i);let gross=get(/monatliche[rn]? Gesamtbeitrag[^.]{0,100}?beträgt\s+([\d.]+,\d{2})/i);let benefit=get(/monatliche Rente von\s+([\d.]+,\d{2})/i);let dynamic=f.match(/jährlich[^.]{0,100}?von\s+(\d+(?:,\d+)?)\s*%/i)?.[1];let end=dateOf(f.match(/Ablauf der Beitragszahlung[^.]{0,60}?(\d{1,2}\.\d{1,2}\.\d{4})/i)?.[1]);let date=z.date||dateOf(f.match(/(?:Hamburg|Stuttgart|[\p{L}]+,)\s*,?\s*(\d{1,2}\.\s*[\p{L}]+\s+\d{4})/u)?.[1])||dateOf(f.match(/Beitragsdynamik\s+(\d{1,2}\.\s*[\p{L}]+\s+\d{4})/i)?.[1]);meta={kind,effective,deadline,payable,gross,benefit,dynamic,end,interval:/monatlich/i.test(f)?'monatlich':'',method:/abbuchen|lastschrift/i.test(f)?'Lastschrift':''};z={...z,vendor:legal?.[1]||z.vendor||company?.[1]||'',number:contractReference(t),date,category:/berufsunf[aä]higkeit/i.test(f)?'Berufsunfähigkeitsversicherung':z.category,amount:payable,net:0,tax:0,due:'',days:0,isInvoice:false,nonExpense:true};}else if(kind!=='Rechnung'){z={...z,isInvoice:false,nonExpense:true,due:'',days:0};}return {...z,meta};}
function interpretV20(t){let z=interpretLegacy(t),lines=t.normalize('NFKC').split(/\r?\n/),f=lines.join(' ');let receipt=/kassenbon|kassenbeleg|tse|bonnummer|kassen[- ]?nr|datum.{0,30}uhrzeit.{0,40}bon/i.test(f)||(/\b(?:summe|total)\b/i.test(f)&&/\b(?:visa|mastercard|barzahlung|girocard|ec[- ]karte)\b/i.test(f));if(!receipt||z.meta.kind==='Vertrag / Vertragsänderung')return z;
let method=f.match(/\b(visa|mastercard|girocard|ec[- ]karte|barzahlung|bar bezahlt|american express)\b/i)?.[1]||'';let cents=v=>Math.round(Number(v.replace(/\./g,'').replace(',','.'))*100);let amounts=l=>[...l.matchAll(/\b\d+(?:\.\d{3})*,\d{2}\b/g)].map(m=>cents(m[0]));let paid=lines.filter(l=>/\b(?:visa|mastercard|girocard|ec[- ]karte|bar bezahlt|barzahlung)\b/i.test(l)).flatMap(amounts);let totals=lines.filter(l=>/\b(?:summe|gesamtbetrag|total|endbetrag)\b/i.test(l)).flatMap(amounts);let unique=a=>[...new Set(a)];let a=unique([...paid,...totals]),amount=a.length===1?a[0]:0;let dates=[];for(let l of lines){if(/\b\d{1,2}[.:]\d{2}\b/.test(l))for(let m of l.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b/g)){let d=validDate(m[3].length===2?2000+ +m[3]:+m[3],m[2],m[1]);if(d)dates.push(d)}}let iso=unique([...f.matchAll(/\b(20\d{2})\s*[-.]\s*(\d{2})-(\d{2})T\d{2}:/g)].map(m=>validDate(m[1],m[2],m[3])).filter(Boolean));let ds=unique(dates),date=iso.length===1&&(!ds.length||ds.includes(iso[0]))?iso[0]:ds.length===1?ds[0]:'';let vendor=z.vendor||lines.slice(0,12).map(l=>l.replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu,'').trim()).filter(l=>l.length>=3&&l.length<65&&!/^(wir|tel|datum|kassenbon|kassenbeleg|rechnung|willkommen|vielen dank)/i.test(l)&&!/^\d/.test(l))[0]||'';let taxRows=lines.filter(l=>/^\s*[A-Z]?\s*\d{1,2}\s*%/.test(l)).map(amounts).filter(a=>a.length===3&&a[0]+a[1]===a[2]);let net=taxRows.reduce((n,a)=>n+a[0],0),tax=taxRows.reduce((n,a)=>n+a[1],0);if(net+tax!==amount){net=0;tax=0}let number=f.match(/(?:bonnummer|bon[- ]?nr\.?|belegnummer)\s*[:#]?\s*(\d+)/i)?.[1]||'';return {...z,vendor,number,date,amount,net,tax,due:'',days:0,isInvoice:true,nonExpense:false,method,meta:{kind:'Kassenbon',method,warnings:[ds.length>1?'Widersprüchliche Datumsangaben – prüfen':'',a.length>1?'Mehrere Zahlungsbeträge – prüfen':'',paid.length&&totals.length&&!totals.includes(amount)?'Summe und Zahlung widersprechen sich – prüfen':''].filter(Boolean)},receiptPaid:!!(method&&paid.length&&amount&&date&&ds.length<=1&&(!totals.length||totals.includes(amount)))};}

function textQuality(t){let words=t.match(/\p{L}{3,}/gu)||[];let meaningful=words.filter(w=>/[aeiouäöü]/i.test(w));return meaningful.length>=4&&meaningful.join('').length>=20;}
function interpretV21(t){let clean=t.normalize('NFKC').replace(/Kiindigung/gi,'Kündigung');let z=interpretV20(clean), lines=clean.split(/\r?\n/).map(x=>x.trim()), f=lines.join(' '), warnings=[...(z.meta.warnings||[])];let kind=z.meta.kind;
if(!textQuality(clean)){return {...z,vendor:'',number:'',date:'',amount:0,net:0,tax:0,due:'',days:0,isInvoice:false,nonExpense:true,receiptPaid:false,category:'Sonstiges',meta:{kind:'Allgemeines Schreiben',warnings:['OCR-Text unzureichend – neues Foto oder manuelle Eingabe.']}}}
if(!z.date){let m=f.match(/\b(\d{1,2})\.\s*(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(\d{4})\b/i);if(m)z.date=validDate(m[3],['januar','februar','märz','april','mai','juni','juli','august','september','oktober','november','dezember'].indexOf(m[2].toLowerCase())+1,m[1]);}
let customer=f.match(/kunden(?:nummer|[- ]?nr\.?)\s*[:.]?\s*(\d[\d-]{2,})/i)?.[1]||'';
if(kind==='Allgemeines Schreiben'&&/kündigung/i.test(f)){let pending=/kündigung.{0,50}(?:bekommen|erhalten|bearbeiten)|kündigung bearbeiten/i.test(f);z.meta.event=pending?'Kündigungseingang – in Bearbeitung':'Kündigung – Vertragsende prüfen';warnings.push(z.meta.event+'; Fixkosten nicht automatisch beenden.');if(/telefon|mobilfunk|telekommunikation|internet|kundenservice|kunden service/i.test(f))z.category='Telefon & Internet';z.number=customer||z.number;z.meta.customer=customer;}
if(kind==='Allgemeines Schreiben'){let legal=z.vendor?.match(/^(.{2,65}?\b(?:GmbH|AG|KG|UG))\b/);if(legal)z.vendor=legal[1];}
if(kind==='Kassenbon'){let candidates=lines.slice(0,16).filter(l=>l.length>=3&&l.length<=65&&/^\p{L}/u.test(l)&&! /\d|^(?:wir|tel|datum|kassenbon|kassenbeleg|rechnung|willkommen|vielen dank|eur|summe|bezahlung|zahlung|visa|mastercard|betrag)|straße|str\.|strasse/i.test(l)&&/\p{L}{3,}/u.test(l));let score=l=>{let words=l.match(/\p{L}+/gu)||[];return words.filter(w=>w.length>=3).length*2+(/^[\p{Lu}\s]+$/u.test(l)?1:0)+(candidates.some(x=>x!==l&&l.toLowerCase().startsWith(x.toLowerCase()+' '))?5:0)};candidates.sort((a,b)=>score(b)-score(a));if(candidates.length)z.vendor=candidates[0];
let money=v=>Math.round(Number(v.replace(',','.'))*100);let rows=[];for(let l of lines){let m=l.match(/^\s*[A-Z]?\s*(\d{1,2}(?:[.,]\d+)?)\s*%\s*Netto\s*(\d+[.,]\d{2})\s*(?:MwSt|USt)\s*(\d+[.,]\d{2})/i);if(m){let rate=Number(m[1].replace(',','.')),n=money(m[2]),tax=money(m[3]);if(Math.abs(Math.round(n*rate/100)-tax)<=1)rows.push([n,tax]);}}if(rows.length){let n=rows.reduce((a,b)=>a+b[0],0),tax=rows.reduce((a,b)=>a+b[1],0);if(n+tax===z.amount){z.net=n;z.tax=tax;}}
if(!z.net&&/mwst|ust|mehrwertsteuer/i.test(f))warnings.push('Steuerwerte nicht sicher erkannt – Original prüfen.');let ref=f.match(/(?:beleg[- ]?nr\.?|belegnummer|bon[- ]?nr\.?|bonnummer)\s*[:#.]?\s*(\d+)/i);if(ref)z.number=ref[1];if(!z.number){let i=lines.findIndex(l=>/datum.*uhrzeit.*bon/i.test(l));if(i>=0){let m=lines[i+1]?.match(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\s+\d{1,2}[:.]\d{2}(?:\s+\d+){3}\s+(\d+)\s*$/);if(m)z.number=m[1];}}if(!z.number)warnings.push('Belegnummer nicht sicher erkannt.');if(/visa debit/i.test(f))z.meta.method=z.method='Visa Debit';}
if(z.insurance){z.meta.insuranceTax=z.insuranceTax||0;z.meta.referenceType='Vertragsreferenz';}z.meta.warnings=warnings;return z;}
function interpretV22(t){
 let z=interpretV21(t), lines=t.normalize('NFKC').split(/\r?\n/).map(l=>l.trim());
 if(z.meta.kind!=='Kassenbon')return z;
 let header=lines.slice(0,Math.max(1,Math.min(18,lines.findIndex(l=>/\b(?:EUR|Artikel|Summe)\b/i.test(l))<0?18:lines.findIndex(l=>/\b(?:EUR|Artikel|Summe)\b/i.test(l)))));
 let candidates=header.map((raw,i)=>({i,v:raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu,'').trim()})).filter(x=>/^[\p{L}][\p{L}\s&.'’-]{3,60}$/u.test(x.v)&&! /^(?:wir\b|tel\b|willkommen|vielen dank|datum|summe|betrag|zahlung|bezahlung|kassenbon|eur\b)/i.test(x.v)&&! /lebensmittel\s*$/i.test(x.v)&&x.v.match(/\p{L}{3,}/u));
 for(let x of candidates){let next=header.slice(x.i+1,x.i+4).join(' ');x.score=(/\b\d{5}\s+\p{L}/u.test(next)?12:0)+(/(?:str\.?|straße|strasse|weg|platz)\s*\d/i.test(next)?8:0)+Math.min(8,(x.v.match(/\p{L}{3,}/gu)||[]).length*3)-x.i*.1;}
 candidates.sort((a,b)=>b.score-a.score);if(candidates[0]?.score>=6)z.vendor=candidates[0].v;else if(!candidates.length||!z.vendor.match(/\p{L}{3,}/u)){z.vendor='';z.meta.warnings.push('Aussteller nicht sicher erkannt.');}
 let idx=lines.findIndex(l=>/datum.*uhrzeit.*\bbon\b/i.test(l));if(idx>=0){for(let l of lines.slice(idx+1,idx+3)){let m=l.match(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\s+\d{1,2}[:.]\d{2}\s+([\d ]+)(?:\s*[^\d\s].*)?$/);if(m){let a=m[1].trim().split(/\s+/);if(a.length>=3&&/^\d{3,8}$/.test(a.at(-1))){z.number=a.at(-1);break;}}}}
 let explicit=t.match(/(?:beleg|bon)\s*[-.]?\s*(?:nr\.?|nummer)\s*[:#.]?\s*(\d{3,12})/i);if(explicit)z.number=explicit[1];
 let rows=[], seen=new Set(), table=lines.findIndex(l=>/mwst|ust/i.test(l)&&/netto/i.test(l));
 for(let [i,l] of lines.entries()){if(table<0||i<table||i>table+5)continue;let m=l.match(/(?:^|\s)([A-Z])\s*(\d{1,2}(?:[.,]\d+)?)\s*%\s*(?:Netto\s*)?(\d+[.,]\d{2})(?!\d)/i);if(!m)continue;let rate=Number(m[2].replace(',','.'));if(![7,19,0].includes(rate)||seen.has(m[1]))continue;let n=/[.,]/.test(m[3])?Math.round(Number(m[3].replace(',','.'))*100):Number(m[3]);if(n<=0)continue;seen.add(m[1]);rows.push({rate,n,tax:Math.round(n*rate/100)});}
 if(rows.length&&Math.abs(rows.reduce((a,r)=>a+r.n+r.tax,0)-z.amount)<=rows.length){z.net=rows.reduce((a,r)=>a+r.n,0);z.tax=z.amount-z.net;z.meta.taxBreakdown=rows.map(r=>({...r,estimated:true}));z.meta.warnings=z.meta.warnings.filter(w=>!w.startsWith('Steuerwerte'));z.meta.warnings.push('Steuerwerte rechnerisch abgeglichen – Original prüfen.');}
 if(z.number)z.meta.warnings=z.meta.warnings.filter(w=>!w.startsWith('Belegnummer nicht'));return z;
}
function normalizeOCRText(text){
 return String(text??'').normalize('NFKC').replace(/­/g,'')
  .replace(/(rechnungs|zahlungs|kunden|vertrags|gesamt|brutto|netto)[-–]\s*\r?\n\s*(nummer|betrag|datum|frist)/gi,'$1$2')
  .replace(/\bRechnungsnurnmer\b/gi,'Rechnungsnummer');
}
function explicitCredit(lines){
 const found=[];
 for(const line of lines){
  const money=line.match(/\b(?:gutschriftbetrag|gutschriftsbetrag|erstattungsbetrag|rückerstattungsbetrag|refund amount|credit total)\s*:?\s*(?:EUR\s*)?[−-]?\s*(\d+(?:[. ,]\d{3})*[,.]\d{2})(?!\d)/i);
  if(!money)continue;
  const [whole,fraction]=[money[1].slice(0,-3).replace(/\D/g,''),money[1].slice(-2)];
  const cents=Number(whole)*100+Number(fraction);
  if(Number.isSafeInteger(cents)&&cents>0)found.push(cents);
 }
 return [...new Set(found)];
}
function labeledEvidence(lines,labels){
 const label=new RegExp('^\\s*(?:'+labels+')\\s*[:=]?\\s*(?:EUR\\s*)?([0-9]+(?:[. \\u202f][0-9]{3})*[,.][0-9]{2})(?:\\s*(?:EUR|€))?\\s*$','iu');
 const observed=new Set();
 for(const line of lines){
  const match=line.match(label);
  if(!match)continue;
  const n=Number(match[1].slice(0,-3).replace(/\D/g,''))*100+Number(match[1].slice(-2));
  if(Number.isSafeInteger(n))observed.add(n);
 }
 return observed.size===1?{value:observed.values().next().value}:{conflict:observed.size>1};
}
function enrichEvidence(z,lines){
 const labels=/^\s*(?:versicherungsschein[- ]nummer|versicherungsnummer|vertragsnummer|vertrags[- ]nr\.?|policennummer)\s*[:;]?\s*(.*)$/i;
 const references=new Map(),plates=new Map();
 for(const [index,line] of lines.entries()){
  const label=line.match(labels);
  if(label){
   const value=(label[1].trim()||lines[index+1]?.trim()||'');
   const compact=value.replace(/[ \/-]/g,'').toUpperCase();
   if(/^[A-Z0-9][A-Z0-9 \/-]{3,34}[A-Z0-9]$/i.test(value)&&/\d/.test(compact)&&
      compact.length>=5&&!/^\d{4}-\d{2}-\d{2}$/.test(value)&&!/^[A-Z]{2,3} \d+ [A-Z]{2,3}$/i.test(value))
    references.set(compact,value);
  }
  const plate=line.match(/^\s*kennzeichen\s*:?\s*([A-ZÄÖÜ]{1,3}[- ]+[A-Z]{1,3}[- ]*\d{1,4}[EH]?)\s*$/i)?.[1];
  if(plate)plates.set(plate.replace(/[- ]/g,'').toUpperCase(),plate);
 }
 if(references.size===1)z.meta.contractRef=references.values().next().value;
 if(references.size>1)z.meta.warnings.push('Mehrere Vertragsreferenzen. Zuordnung im Original prüfen.');
 if(plates.size===1)z.meta.plate=plates.values().next().value;
 if(plates.size>1){delete z.meta.plate;z.meta.ambiguousPlate=true;z.meta.warnings.push('Mehrere Kennzeichen. Zuordnung im Original prüfen.');}
 const evidence=z.meta.observedAmounts={};
 const warnings=z.meta.warnings;
 const rules=z.meta.kind==='Steuerbescheid'
  ?[['assessedTax','Festgesetzte (?:Einkommensteuer|Steuer)'],['taxRefund','Steuererstattung|Erstattungsbetrag'],['taxDue','Nachzahlung|Nachzahlungsbetrag']]
  :/versicherung|police/i.test(lines.join(' '))?[['benefit','Versicherungsleistung|Auszahlungsbetrag|Leistungsbetrag']]:[];
 for(const [key,labels] of rules){
  const match=labeledEvidence(lines,labels);
  if(match.value!==undefined){
   evidence[key]=match.value;
   if(key==='benefit'&&z.meta.kind==='Vertrag / Vertragsänderung')z.meta.benefit=match.value;
  }
  if(match.conflict){
   if(key==='benefit')delete z.meta.benefit;
   warnings.push('Widersprüchliche Angaben zur Position '+labels.split('|')[0]+'.');
  }
 }
}
function interpretDoc(input){
 const t=normalizeOCRText(input);
 let z=interpretV22(t), lines=t.normalize('NFKC').split(/\r?\n/), f=lines.join(' '), w=z.meta.warnings||[];z.meta.warnings=w;
 enrichEvidence(z,lines);
 if(['Allgemeines Schreiben','Rechnung','Gutschrift / Erstattung'].includes(z.meta.kind)&&
    /versicherung|police/i.test(f)&&lines.some(line=>/^\s*(?:Leistungsabrechnung|Leistungsbescheid|Schadenabrechnung|Schadenzahlung)\b/i.test(line))&&
    !/Beitragsrechnung|Rechnungsbetrag|Zahlungsaufforderung/i.test(f)){
  z.meta.kind='Versicherungsleistung';z.amount=z.net=z.tax=0;z.due='';z.days=0;
  z.nonExpense=true;z.isInvoice=false;z.receiptPaid=false;
 }
 if(z.meta.kind==='Allgemeines Schreiben' && z.meta.event){z.meta.kind=/in Bearbeitung/.test(z.meta.event)?'Kündigungseingang':'Kündigung / Vertragsende';z.amount=0;z.nonExpense=true;return z;}
 const credit=/\b(?:gutschrift|gutschriftbetrag|gutschriftsbetrag|rückerstattung|erstattungsbetrag|rückerstattungsbetrag|credit note|refund amount)\b/i.test(f);
 if(credit&&textQuality(t)&&['Gutschrift / Erstattung','Allgemeines Schreiben','Rechnung'].includes(z.meta.kind)){
  const values=explicitCredit(lines);
  z.meta.kind='Gutschrift / Erstattung';z.nonExpense=true;z.isInvoice=false;
  if(values.length===1)z.amount=values[0];
  if(values.length>1){z.amount=0;w.push('Widersprüchliche Gutschriftbeträge.')}
 }
 const moneyLines=lines.filter(line=>/\b(?:betrag|total|summe|zahlbar|zahlung|refund|barzahlung|netto|brutto|vat)\b|(?:betrag|preis|total)\b/i.test(line));
 if(moneyLines.some(line=>/(?:(?:^|[^A-Z])(?:USD|CHF|GBP|JPY|CAD|AUD)(?:$|[^A-Z])|[$£¥])/i.test(line)&&/\d/.test(line))){
  z.amount=z.net=z.tax=0;z.receiptPaid=false;
  w.push('Fremdwährung auf einer Betragszeile. Eurobetrag manuell prüfen.');
  return z;
 }
 if(!['Allgemeines Schreiben','Rechnung'].includes(z.meta.kind)||z.insurance)return z;
 let totalLines=lines.filter(l=>/\b(?:gesam[m]?it?betrag|gesamtbetrag|rechnungsbetrag|bruttobetrag)\b/i.test(l));
 let amounts=totalLines.flatMap(l=>[...l.matchAll(/(?<![\d.,−-])\b(\d+(?:[.,]\d{3})*[.,]\d{2})(?![\d.,%])/g)].map(m=>Math.round(Number(m[1].replace(/[.,](?=\d{3}(?:[.,]|$))/g,'').replace(',','.'))*100)));
 if(!Number.isSafeInteger(z.amount)||z.amount<0){z.amount=0;z.receiptPaid=false;w.push('Ungültiger Rechnungsbetrag.')}
 let unique=[...new Set(amounts.filter(a=>Number.isSafeInteger(a)&&a>0))];
 if(unique.length>1&&z.meta.kind==='Rechnung'){
  z.amount=z.net=z.tax=0;z.receiptPaid=false;
  w.push('Widersprüchliche Rechnungsbeträge. Bitte im Original prüfen.');
  return z;
 }
 let evidence=/fahrzeug|werkstatt|zahlungsziel|fällig|rechnungsnummer|mwst|umsatzsteuer/i.test(f);
 if(unique.length===1&&evidence&&unique[0]>0){let a=unique[0];if(!z.amount||z.amount===a){z.amount=a;z.meta.kind='Rechnung';z.isInvoice=true;z.nonExpense=false;if(!z.vendor){let v=lines.slice(0,12).find(l=>/^\s*(?:[\p{L}-]+\s+){0,4}(?:KFZ[- ]WERKSTATT|AUTOHAUS|WERKSTATT)\s*$/iu.test(l));if(v)z.vendor=v.trim();}let pairs=[];for(let l of lines){let m=l.match(/\b(\d{1,2})\s*%\s*(\d+[.,]\d{2})\b/);if(!m)continue;let tax=Math.round(Number(m[2].replace(',','.'))*100),net=a-tax;if(net>0&&tax>0&&[7,19].some(r=>Math.round(net*r/100)===tax)&&lines.some(x=>new RegExp('(?:^|\\D)'+net+'(?:\\D|$)|(?:^|\\D)'+Math.floor(net/100)+'[.,]'+String(net%100).padStart(2,'0')+'(?:\\D|$)').test(x))){pairs.push([net,tax]);}}let keys=[...new Set(pairs.map(x=>x.join(',')))];if(keys.length===1&&!z.net&&!z.tax){[z.net,z.tax]=keys[0].split(',').map(Number);w.push('Steuerwerte rechnerisch rekonstruiert – Original prüfen.');}if(!z.date)z.due='';w.push('Rechnungsdaten am Original prüfen.');}}
 if(z.meta.kind==='Rechnung'&&z.category==='Auto'){let km=f.match(/(?:km[- ]stand|kilometerstand)\s*[:]?\s*(\d{1,3}(?:[. ]\d{3})+|\d{4,7})/i);if(km)z.meta.mileage=km[1];let plate=f.match(/kennzeichen\s*:?\s*([A-ZÄÖÜ]{1,3}[- ]+[A-Z]{1,3}[- ]*\d{1,4}[EH]?)\b/i);if(plate&&!z.meta.ambiguousPlate)z.meta.plate=plate[1];if(km||plate)w.push('Fahrzeugdaten erkannt – Original prüfen.');}return z;
}

const OCR_FIELDS={vendor:'Aussteller',number:'Referenz',date:'Datum',due:'Fälligkeit',amount:'Brutto',net:'Netto',tax:'Steuer'};
function mergeOCRFields(base,alternatives,{conflictsOnly=false}={}){
 const result=structuredClone(base),evidence={},warnings=result.meta.warnings||(result.meta.warnings=[]);
 const compatible=alternatives.filter(a=>a.meta.kind===base.meta.kind);
 for(const [field,label] of Object.entries(OCR_FIELDS)){
  const present=value=>typeof value==='number'?value>0||field==='tax'&&value===0&&base.exempt:value!==undefined&&value!==null&&value!=='';
  const baseValue=base[field],sameDocument=field==='amount'?compatible:compatible.filter(a=>
   !base.amount||!a.amount||a.amount===base.amount);
  const values=sameDocument.map(a=>a[field]).filter(present);
  const groups=new Map();
  for(const value of (present(baseValue)?[baseValue,...values]:values)){
   const key=typeof value==='string'?value.trim().normalize('NFKC').toLowerCase():value;
   const group=groups.get(key)||{value,count:0};
   group.count++;
   groups.set(key,group);
  }
  if(groups.size>1){
   evidence[field]='Widerspruch';
   result[field]=typeof baseValue==='number'?undefined:'';
   warnings.push(label+' widersprüchlich erkannt. Bitte im Original prüfen.');
  }else if(groups.size===1){
   const only=groups.values().next().value;
   if(!conflictsOnly&&only.count>=2){evidence[field]='Übereinstimmend';result[field]=only.value}
   else evidence[field]=present(baseValue)?'Einzelbeleg':'Nicht übernommen';
  }
 }
 if(result.amount!=null&&result.net!=null&&result.tax!=null&&result.net+result.tax!==result.amount){
  result.net=result.tax=undefined;
  evidence.net=evidence.tax='Summe widersprüchlich';
  warnings.push('Netto und Steuer ergeben nicht den Bruttobetrag.');
 }
 if(!result.amount)result.receiptPaid=false;
 result.meta.evidence=evidence;
 return result;
}

if(typeof module!=='undefined')module.exports={validDate,findDue,extractDoc,contractReference,textQuality,normalizeOCRText,interpretDoc,mergeOCRFields};
