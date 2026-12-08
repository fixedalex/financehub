# Performancevergleich FinanceHub RC2 und RC3

## Aufbau

Dasselbe Skript lief gegen RC2 (`9ef1557`) und einen eingefrorenen RC3-Arbeitsstand mit den neuen Speicher- und Finanzpfaden. Pro Profil gab es 10.000 Buchungen, 100 Verträge, 20 Immobilien und 10 Fahrzeuge. Sechs wiederholte synthetische Dateivorlagen umfassen PDFs mit gerasterten Seiten, JPEG-Fotos und PNG-Bilder. Die Dateigrößen reichen von 8.439 bis 1.254.426 Bytes. Vorlagen wiederholen sich, ihre verschlüsselten Umschläge verwenden individuelle IVs. Die Profile enthalten 29.364.375 bzw. 146.821.875 Bytes Dateiinhalte vor Base64 und Verschlüsselung.

Codex Cloud, Linux x86_64, Intel Xeon Platinum 8573C, Cgroup-Quote 2 Kerne und 8 GiB RAM. Headless Chromium 156.0.8078.79 und Playwright 1.62.0, mobil emulierter Viewport 390 × 844. Die App wurde über Loopback geladen. Das kleinere Profil hat zwei Entsperrmessungen je Version bei installiertem Service Worker. Im größeren Profil wurde der Service Worker für beide Versionen blockiert und je Version einmal gemessen. Nebenlast durch die Regression und den parallelen Messlauf kann die Einzelwerte beeinflussen. Die Messwerte eignen sich für den Vergleich der Pfade und sind keine Android-Garantie.

## 1.000 Dokumente

| Messung | RC2 | RC3 |
| --- | ---: | ---: |
| Neu laden und entsperren | 26,137 s | 3,005 s |
| JS-Heap nach dem Entsperren | 97,0 MiB | 35,4 MiB |
| Größten Anhang abrufen | 0,000 s | 0,314 s |
| Gezielte Volltextsuche | 0,035 s | 0,007 s |
| Eine zusätzliche Buchung speichern | 0,340 s | 0,593 s |
| Verschlüsselte Daten lesen und Backup-Blob erzeugen | 0,714 s | 1,900 s |
| Backup einlesen und vollständig prüfen | 24,657 s | 19,736 s |
| Geprüftes Backup speichern | 1,336 s | 8,048 s |
| Größe des verschlüsselten Backups | 52,6 MiB | 52,6 MiB |
| Browser-Schätzung des Ursprungsspeichers | 76,8 MiB | 76,8 MiB |

Entsperrzeit in diesem Profil rund 89 % kürzer. Einzelmessungen in ms für RC2 19369, 32904 und RC3 3377, 2633.

## 5.000 Dokumente

| Messung | RC2 | RC3 |
| --- | ---: | ---: |
| Neu laden und entsperren | 76,298 s | 1,188 s |
| JS-Heap nach dem Entsperren | 208,0 MiB | 6,8 MiB |
| Größten Anhang abrufen | 0,000 s | 0,090 s |
| Gezielte Volltextsuche | 0,011 s | 0,006 s |
| Eine zusätzliche Buchung speichern | 0,766 s | 0,236 s |
| Verschlüsselte Daten lesen und Backup-Blob erzeugen | 3,111 s | 4,409 s |
| Backup einlesen und vollständig prüfen | 41,925 s | 24,002 s |
| Geprüftes Backup speichern | 1,666 s | 11,082 s |
| Größe des verschlüsselten Backups | 253,8 MiB | 253,8 MiB |
| Browser-Schätzung des Ursprungsspeichers | 259,5 MiB | 259,5 MiB |

Entsperrzeit in diesem Profil rund 98 % kürzer.

Ein früherer RC2-Lauf mit denselben 5.000 Dateivorlagen und aktivem Service Worker ergab 22,643 s, 25,112 s und 22,882 s für Neuladen und Entsperren. Der spätere Einzelwert von 76,298 s entstand unter paralleler Last. Die Spannweite zeigt den Einfluss der Laufzeitbedingungen. Der Nachweis, dass RC3 beim Entsperren keine Anhänge liest, stammt zusätzlich aus der instrumentierten Browser-Regression.

## Einordnung

RC2 hält Anhänge bereits nach dem Entsperren im Speicher. Die Messung „größten Anhang abrufen“ ist dort ein Speicherzugriff. RC3 liest und authentifiziert die Datei erst zu diesem Zeitpunkt. Der gemessene Browser-Heap ist die belegte JS-Heap-Größe unmittelbar nach dem letzten Entsperren, kein Spitzenwert des Browsers. Die Ursprungsschätzung kann den PWA-Cache enthalten.

Die Blob-Zeile misst das Lesen und Assemblieren, ohne den zusätzlichen Export-Auditpfad. „Backup einlesen und vollständig prüfen“ umfasst JSON-Einlesen, PBKDF2 und AES-GCM für alle Blöcke. RC2 kann beim erneuten Speichern desselben Testbestands unveränderte Blöcke wiederverwenden. RC3 schreibt Anhänge bei einem vollständigen Import neu. Daher sinkt die Entsperrlatenz, während Wiederherstellungen je nach Umfang länger dauern. Ein Stromformat für vollständige Sicherungen bleibt ein Folgeprojekt.

## Reproduktion

```sh
git worktree add --detach /tmp/financehub-rc2 9ef1557
CHROMIUM_PATH=/usr/bin/chromium python3 tests/performance.py --baseline /tmp/financehub-rc2 --documents 5000 --reload-runs 1
```

Der [RC2-Bericht](RC2-PERFORMANCE.md) verwendet gleich große künstliche Binäranhänge und ist aufgrund anderer Dateiverteilungen keine direkte Vergleichsbasis.
