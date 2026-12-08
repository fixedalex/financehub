# FinanceHub

FinanceHub ist eine lokale Web-App für persönliche Finanzen und Dokumente. Die bestehende PWA wird über dieselbe Adresse und denselben Service Worker aktualisiert. Der Entwicklungsstand für V3.0 liegt bis zur Freigabe auf `develop-v3`. [Produktive FinanceHub-URL](https://fixedalex.github.io/financehub/)

## Reguläres Update

In der bisherigen App eine verschlüsselte Sicherung erstellen. Nach Freigabe FinanceHub an der bisherigen Adresse öffnen. Sind mehrere FinanceHub-Fenster geöffnet, alle vollständig schließen und die bestehende App erneut öffnen. Die erste Anmeldung in V3.0 übernimmt den bisherigen Tresor. Eine zusätzliche Installation ist nicht erforderlich.

## Entwicklung und Tests

Im Repository kann für Entwicklung und Tests ein lokaler Loopback-Server gestartet werden. OCR und PDF-Verarbeitung verwenden mitgelieferte Laufzeitdateien.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
python3 -m pip install playwright==1.51.0
python3 -m playwright install chromium
node --test tests/*.test.cjs
python3 tests/browser.py
python3 tests/upgrade.py
python3 tests/ocr_corpus.py
```

Die Upgrade-Prüfung benötigt den V2.3.0-Commit aus der Git-Historie. `CHROMIUM_PATH` kann für einen lokal installierten Chromium-Browser gesetzt werden.

[Freigabe und Rückkehr](docs/V3.0-RELEASE.md) · [Testbericht](docs/V3.0-TESTS.md) · [Android-Abnahme](docs/V3.0-ANDROID.md) · [Roadmap](ROADMAP.md)
