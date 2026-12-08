# Performancebericht für FinanceHub V3.0 RC2

Zwei synthetische Profile mit jeweils 10.000 Buchungen, 5.000 Dokumenten, 100 Verträgen, 20 Immobilien und 10 Fahrzeugen. Jedes Dokument enthält einen kurzen fiktiven OCR-Text und einen deterministisch erzeugten binären Anhang. Die Anhänge testen Speicherung und Suche. Sie bilden keine OCR-gelesenen realen Scans ab.

## Messaufbau

Linux x86_64 in Codex Cloud auf Intel Xeon Platinum 8573C, 3 sichtbare logische CPUs, Cgroup-Quote 2 CPU-Kerne, 8 GiB Cgroup-RAM. Chromium 156.0.8078.79 und Playwright 1.62.0, mobil emulierter Viewport 390 × 844. Die App wurde über Loopback geladen. Ein Durchlauf je Profil während des Entwicklungszyklus. Die Werte sind Beobachtungen dieser Umgebung und keine Android-Latenzgarantien.

| Messung | 2 KiB pro Anhang | 16 KiB pro Anhang |
| --- | ---: | ---: |
| Erster Import in den Testtresor | 4.289 ms | 13.353 ms |
| App-Ansichten nach Import rendern | 335 ms | 344 ms |
| Erste Archivsuche | 16 ms | 8 ms |
| Weitere Archivsuche, Mittelwert aus 20 Abfragen | 2,80 ms | 0,55 ms |
| Backup-Blob erzeugen | 727 ms | 1.084 ms |
| Backup einlesen, Schlüssel ableiten und prüfen | 6.096 ms | 27.903 ms |
| Geprüften Bestand im gleichen Tresor speichern | 712 ms | 691 ms |
| Neuladen und entsperren | 5.949 ms | 28.502 ms |
| Backup-Bytes | 23.355.411 | 150.795.411 |
| Ursprungsspeicher laut Browser-Schätzung | 49.648.655 B | 175.903.759 B |
| JS-Heap nach der Operation laut Chromium CDP | 28.820.572 B | 168.726.704 B |

Ein früher 2-KiB-Lauf benötigte rund 1,44 Sekunden für das Rendering. In den späteren Profilen beanspruchte dieser Schritt etwa 0,34 Sekunden. Die Läufe wurden unter unterschiedlichen Lastbedingungen ausgeführt, daher ist dies kein kontrollierter Geschwindigkeitsvergleich. Browserwerte für belegten Ursprungsspeicher enthalten auch den PWA-Cache. Der JS-Heap ist kein Spitzenwert des Gesamtspeichers. Die CPU-Zeit unter konkurrierenden Tasks kann schwanken.

Die Wiederherstellungszeit umfasst Prüfung plus Speichern. Der Lauf stellt im bereits geöffneten Testtresor wieder her und darf dort unveränderte Anhänge wiederverwenden. Ein Import in einen anderen Tresor verschlüsselt die Anhänge neu und kann länger dauern. Das vollständige Entschlüsseln des Speichers beim Start sowie das Einlesen großer JSON-Backups bleiben die dominanten Grenzen.

## Reproduktion

```sh
CHROMIUM_PATH=/usr/bin/chromium ATTACHMENT_BYTES=2048 python3 tests/performance.py
CHROMIUM_PATH=/usr/bin/chromium ATTACHMENT_BYTES=16384 python3 tests/performance.py
```
