# FinanceHub

FinanceHub ist eine lokale Web-App für persönliche Finanzen und Dokumente. Die produktive V3.0-PWA läuft an der bestehenden Adresse. V3.1 RC1 wird auf `develop-v3.1` geprüft. [Produktive FinanceHub-URL](https://fixedalex.github.io/financehub/)

## Release-Kandidat lokal öffnen

Die ZIP-Datei in einen leeren Ordner entpacken und in diesem Ordner starten.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

FinanceHub öffnet unter `http://127.0.0.1:3000/`. Chrome und Chromium bieten die Installation als PWA an. Der lokale Testursprung hat einen eigenen Browserdatenspeicher. Zum Test einer Übernahme dort ausschließlich synthetische Sicherungen importieren. OCR- und PDF-Laufzeitdateien sind enthalten.

Bei einer späteren Freigabe bleibt die bisherige PWA-Adresse der Updatepfad. Vorher mit der bisherigen V3.0-App eine verschlüsselte Sicherung erstellen und prüfen. Für den Wechsel alle alten Fenster schließen und die App über das vorhandene Symbol öffnen. Bei der ersten erfolgreichen Anmeldung kopiert V3.1 den V3.0-Tresor. Die Sicherung und der alte Browserbestand bleiben für eine Rückkehr verwendbar.

## Entwicklung und Tests

```sh
python3 -m pip install playwright==1.51.0
python3 -m playwright install chromium
node --test tests/*.test.cjs
python3 tests/browser.py
python3 tests/upgrade.py
python3 tests/ocr_corpus.py
```

Die Upgrade-Prüfung benötigt die Produktionscommits von V2.3.0 und V3.0 aus der Git-Historie. `CHROMIUM_PATH` kann für einen lokal installierten Chromium-Browser gesetzt werden.

[Änderungsprotokoll](docs/V3.1-CHANGELOG.md) · [Testbericht](docs/V3.1-TESTS.md) · [Performancebericht](docs/V3.1-PERFORMANCE.md) · [Sicherheitsanalyse](docs/V3.1-SECURITY.md) · [Android-Abnahme](docs/V3.1-ANDROID.md) · [Roadmap](ROADMAP.md)
