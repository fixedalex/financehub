# Testbericht für FinanceHub V3.0 RC3

| Suite | Fälle |
| --- | ---: |
| Node, Finanzgrundlagen und Kalendermodell | 37 |
| Node, Dokumentparser und OCR-Nachbearbeitung | 98 |
| Node, Buchung, Raten, Verrechnung, Kredit und Immobilien | 141 |
| Playwright Chromium, Funktion und Integration | 41 |
| **Summe** | **317** |

Jede Zahl entspricht registrierten Testfällen im jeweiligen Testläufer. Assertions und Unterfälle innerhalb eines Browser-Tests werden nicht zusätzlich gezählt. Der Testbestand erweitert die 68 Fälle aus RC2 um konkrete Betragsformate, Dokumentlayouts, Fehlermuster, Ratenzustände, Kreditzuordnungen und Wiederherstellungssituationen. Die Performance-Messungen gehören nicht zu den 317 Fällen.

## Prüfumfang

- **Echte Bild-OCR.** Vier Playwright-Prüfungen führen die mitgelieferte Tesseract-Engine offline aus. Sie verwenden ein einzelnes Foto, zwei leicht unscharfe Seiten, ein schräges Foto mit Schattenverlauf und ein seitlich gedrehtes Bild. Eine weitere PDF-Prüfung extrahiert eine echte Textebene. Die 98 Node-Fälle testen Textverarbeitung und Feldlogik ohne Bilder.
- **Sicherheit und Migration.** Geprüft sind alte V1-/V2-Umschläge und RC2, falsches Kennwort, manipulierter Ciphertext, vertauschte Abschnitte, fehlender Anhang, gemischte Generationen, Transaktionsabbruch, konkurrierende Tabs und die Sperre während des Arbeitsablaufs. Ein instrumentierter Browser zählt IndexedDB-Abfragen und prüft, dass beim Entsperren kein Dateiblob gelesen wird. Das ausgewählte Dokument löst genau einen Anhangzugriff aus.
- **Finanzen.** Centgenaue Eingaben, Rundungen, Zahlungen und Gegenbuchungen, Kreditraten mit Sondertilgung, geplante und gebuchte Zahlungen, unzulässige Zuordnungen, offene Beträge nach Löschen und Immobilienkennzahlen sind separat abgedeckt. Browser-Tests prüfen die vollständigen Abläufe von Formular und IndexedDB bis zur Prognose.
- **Bedienung.** Navigation, Dokumentseiten, Volltextsuche, lokale Offline-Dateien, Exportdateien und mobile Chromium-Ansichten bei 320, 390 und 412 CSS-Pixeln bleiben im Regressionsumfang.

## Reproduktion

```sh
node --test tests/*.test.cjs
CHROMIUM_PATH=/usr/bin/chromium python3 tests/browser.py
```

Der lokale Browser war Chromium 156 mit Playwright 1.62.0. GitHub Actions führt die Suite unabhängig auf Ubuntu 24.04 mit Node 22 und Playwright 1.51.0 aus. Benutzerinhalte, echte Finanzdaten und kostenpflichtige Dienste wurden nicht verwendet. Für physische Android-Geräte gilt die [Abnahmecheckliste](RC2-ANDROID.md).
