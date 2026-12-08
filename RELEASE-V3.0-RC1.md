# FinanceHub V3.0 RC1

## Änderungen seit dem bisherigen Entwicklungsbranch

- Build 7 aus der angehängten ZIP integriert. Sie enthielt `index.html` und `sw.js`. Die vorhandenen Icons, das Manifest und der GitHub-Workflow blieben Grundlage des RC.
- Der Buchungstest füllt das Pflichtfeld Kategorie und prüft das Speichern auch nach Neuladen und erneutem Entsperren.
- Verschlüsselte Altbestände werden erst nach erfolgreicher Authentifizierung umgeschrieben. Tresor-Metadaten und einzelne AES-GCM-Blöcke werden in derselben IndexedDB-Transaktion geschrieben. Eine Revision verhindert, dass ein veralteter Tab eine neuere Änderung überschreibt.
- Das verschlüsselte Integritätsverzeichnis bindet die Blöcke über ihre IVs an denselben Stand. Die Prüfung erkennt fehlende, beschädigte und zwischen Ständen ausgetauschte Blöcke. Der Import prüft die Struktur vor der Wiederherstellung und verschlüsselt die Daten mit dem Schlüssel des aktuellen Tresors.
- PDF.js 4.10.38 sowie Tesseract.js 5.1.1 mit Core 5.1.1 und den kompakten Sprachmodellen Deutsch und Englisch liegen lokal unter `vendor/`. Die Lizenzdateien der Komponenten liegen bei. Der Service Worker lädt die Laufzeitdateien beim ersten Start in den Cache.
- PDF-Text wird vor OCR direkt extrahiert. Für Bilder und gescannte PDF-Seiten gibt es Kontrastdurchläufe und bei hinreichend klaren Kanten eine Perspektivkorrektur. Das Archiv verwendet die bereits importierte Datei. Die Bildkorrektur betrifft die Texterkennung.
- OCR-Vorschläge bleiben überprüfbar. Bei einem vollständig erkannten Kennzeichen kann die App ein eindeutig passendes Fahrzeug vorschlagen. Unsichere Rechnungszuordnungen bleiben zur manuellen Auswahl offen.
- Zahlungen werden nur bei eindeutiger Zuordnung automatisch mit einer vorhandenen Ausgabe verbunden. Reguläre Dokumente ohne Zahlungsstatus werden bei der Zuordnung übersprungen.
- Fahrzeug- und Vertragsdaten sind in den vorhandenen Formularen bearbeitbar. Die monatliche Planung lässt beendete und abgelaufene Verträge aus.
- Auf schmalen Viewports sind die Navigation und die Verwaltungsformulare besser per Touch bedienbar. Das erste Übernehmen der Seite durch den Service Worker löst keinen abrupten Reload mehr aus. Die Rasterung großer PDF-Seiten ist auf 2.400 Pixel an der längsten Seite begrenzt.

## Testabdeckung

Die Browser-Suite verwendet ausschließlich synthetische Daten. Sie prüft Buchungen und erneutes Entsperren, Klartextmigration, verschlüsselte V1-Migration, den geteilten Build-7-Tresor mit Anhang, Sicherung und Wiederherstellung, Erkennung beschädigter und gemischter Sicherungen, konkurrierende Tabs, eindeutige und mehrdeutige Zuordnungen, manuelle Zahlung, Klassifikation, Bildgeometrie, OCR-Wiederholung und Abbruchlogik, Offline-PDF, Offline-Foto-OCR, Fahrzeuge, Verträge und mobile Navigation bei 320, 390 und 412 CSS-Pixeln.

## Durchgeführte Prüfungen

- Kompatibilitätslauf nach dem Build-7-Import mit korrigiertem Kategorie-Pflichtfeld. Beide ursprünglichen Chromium-Tests erfolgreich.
- Nach Einbindung der Offline-Ressourcen zeigte ein Zwischenlauf einen Reload während der ersten Service-Worker-Übernahme. Nach der Korrektur waren beide ursprünglichen Tests erfolgreich.
- Vollständige Läufe mit Playwright 1.62.0 und Chromium 156. Zuerst 14 von 14 und für den RC 17 von 17 Tests bestanden. Foto-OCR und PDF-Textextraktion liefen bei simuliert unterbrochener Netzwerkverbindung.
- JavaScript-Syntax für App und Service Worker, vollständige lokale Cache-Liste und ZIP-Integrität mit den lokal installierten Werkzeugen geprüft.

## Verbleibende Einschränkungen

- Android wurde im mobilen Chromium-Modus geprüft. Physische Geräte, Kamera, Passkeys und Speicherverhalten nach Betriebssystem-Updates sind separat zu prüfen.
- OCR und Dokumentklassifikation verwenden Heuristiken. Felder, Beträge und Zuordnungen sollten vor der Übernahme geprüft werden. Der RC enthält Sprachmodelle für Deutsch und Englisch.
- Die Web-App benötigt einen lokalen HTTP-Ursprung auf Loopback oder HTTPS. Der erste Service-Worker-Start lädt rund 15 MB vom App-Ursprung. Browserdaten können gelöscht werden. Regelmäßig eine verschlüsselte Sicherung exportieren.
- Ältere Sicherungen bleiben lesbar und haben nur die Integritätsgarantien ihres Formats. Ein vollständiger älterer Sicherungsstand kann absichtlich wiederhergestellt werden. Es gab kein externes Sicherheitsaudit.
- Dokumentimport bis 10 MB pro Datei bzw. erzeugter Datei und PDF-OCR auf maximal 30 Seiten. Große Archive und ungünstig belichtete Fotos wurden nicht auf Einsteigergeräten gemessen.
