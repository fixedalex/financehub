# FinanceHub

FinanceHub ist eine lokale Web-App für persönliche Finanzen und Dokumente. Der Entwicklungsstand für V3.0 befindet sich auf `develop-v3`.

## Lokal starten

Das Release-Paket entpacken oder dieses Repository auschecken. Im Ordner mit `index.html` ausführen:

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

[FinanceHub lokal öffnen](http://127.0.0.1:3000/). Die URL für spätere Aufrufe beibehalten, da der Tresor an den Browser und den Ursprung gebunden ist. Für Android ist auf dem Gerät ein lokaler Server oder ein HTTPS-Ursprung nötig. Nach der ersten vollständigen Einrichtung des Service Workers kann die PWA offline geöffnet werden. Für OCR und PDF-Verarbeitung liegen alle Laufzeitdateien im Paket.

## Tests

```sh
python3 -m pip install playwright==1.51.0
python3 -m playwright install chromium
node --test tests/core.test.cjs
python3 tests/browser.py
```

Der Workflow `FinanceHub browser tests` führt die Tests aus und stellt nach einem erfolgreichen Lauf das RC-Paket als GitHub-Actions-Artefakt bereit. `CHROMIUM_PATH` kann für einen lokal installierten Chromium-Browser gesetzt werden.

## Release-Kandidat RC2

[Änderungsprotokoll](docs/RC2-CHANGELOG.md) · [Testbericht](docs/RC2-TESTS.md) · [Performancebericht](docs/RC2-PERFORMANCE.md) · [Sicherheitsanalyse](docs/RC2-SECURITY.md) · [Android-Checkliste](docs/RC2-ANDROID.md) · [Roadmap](ROADMAP.md)
