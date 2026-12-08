# Testbericht für FinanceHub V3.0 RC2

## Ausführung

| Suite | Umfang |
| --- | ---: |
| Node Unit-Tests | 37 |
| Playwright Chromium | 31 |
| Summe separat gemeldeter Tests | 68 |
| Synthetische Lastprofile | 2 |

Die Auswertung zählt die 14 Textparser-Layouts als Unterfälle innerhalb eines Browser-Tests. Die Varianten für Ciphertext-Manipulationen, die Format-Downgrade-Versuche und die Viewport-Prüfungen werden ebenfalls innerhalb ihrer Browser-Tests gezählt. Das Ziel von 300 Fällen bleibt offen und ist in der [Roadmap](../ROADMAP.md) erfasst.

Die lokale Ausführung verwendete Node 24, Python 3.12, Playwright 1.62.0 und Chromium 156. GitHub Actions führt die Suite separat mit Node 22 und Playwright 1.51.0 aus. Alle Datensätze, OCR-Vorlagen und Sicherungen wurden für die Tests synthetisch erstellt.

## Abdeckung

- **Bild-OCR.** Zwei Browser-Tests führen Tesseract tatsächlich aus. Einer erkennt ein einzelnes synthetisches Foto, der andere zwei kontrastärmere und leicht weichgezeichnete Seiten. Beide arbeiten offline. Die Offline-PDF-Probe nutzt eine echte PDF-Datei mit Textebene und prüft Extraktion, keine Bild-OCR. Perspektivgeometrie, Wiederholungslogik, Feldkonsens und 14 Textlayouts sind separat geprüft.
- **Sicherheit und Wiederherstellung.** V1, Build 7 und RC1 werden als alte Umschläge tatsächlich migriert. Der Browser prüft falsches Kennwort, Manipulation, Format-Downgrade, fehlenden Header, absichtlich abgebrochene IndexedDB-Transaktion, zweiten Tab, ungültige Datensätze und den Import nach Export.
- **Finanzen.** Centgenaue Buchung, Persistenz nach Neustart, manueller Zahlungsweg, eindeutige und mehrdeutige Zuordnung, Wiedereröffnung nach Löschen, gelernte Kategorie, Kalendermonate, Zinsen, Tilgung, Sondertilgung, Vertragszahlung und Liquidität.
- **Objekte und Oberfläche.** Wohneinheit zur Buchung, Kreditplan bis nach Neuladen, Vertragsbeitragswechsel und Kündigungshinweis, bestehende Fahrzeugbearbeitung, Archivseiten, Volltextsuche und mobile Touch-Navigation bei 320, 390 und 412 CSS-Pixeln.
- **Last.** Wiederholbare Chromium-Messung mit den vollständigen Zielstückzahlen. Die [Messwerte und Grenzen](RC2-PERFORMANCE.md) sind separat dokumentiert.

## Entwicklungszyklen

Die ursprünglichen 17 Browser-Tests wurden nach der Tresorumstellung und nach Einbau der Suche und Planung erneut ausgeführt. Beim Einbau der Beitragshistorie fing die Syntaxprüfung einen fehlerhaften Zeilentrenner ab. Danach bestanden die erweiterten 29 Browser-Tests und die Rechentests. Die Schlussrunde ergänzt den direkten RC1-Migrationsnachweis und den Negativtest für authentifizierte, strukturell ungültige Buchungen.
