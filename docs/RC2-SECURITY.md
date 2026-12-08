# Sicherheitsanalyse für FinanceHub V3.0 RC2

## Daten und Vertrauensgrenzen

Finanzdaten, OCR-Texte, Zuordnungen und Anhänge werden lokal im Browser verarbeitet. OCR- und PDF-Laufzeitdateien gehören zum Paket. Es gibt keinen Server für persönliche Buchungen, keinen Cloud-Sync und keine externe Texterkennung. Der lokale HTTP-Server liefert Programmdateien. Ein HTTPS-Ursprung ist für die Ausführung außerhalb von Loopback erforderlich. Ursprung, Browserprofil und Browserdatenspeicher bestimmen, welcher Tresor sichtbar ist.

Der Tresor schützt ruhende Daten gegen Lesen und gegen Veränderungen ohne den Schlüssel. Ein kompromittierter Browser oder App-Ursprung kann während einer Entsperrung Daten lesen. Die App hat kein separates Hardware-Sicherheitsmodul. Das Laufzeitprotokoll der OCR enthält Status, Zeitpunkte und Dauer in LocalStorage. OCR-Inhalte gehören nicht in dieses Protokoll.

## Verschlüsselung, Speicherung und Migration

- PBKDF2-SHA-256 leitet mit 600.000 Iterationen und zufälligem Salz einen AES-GCM-256-Schlüssel ab. Pro neuem Block wird ein 96-Bit-IV erzeugt.
- Im V3-Umschlag authentifiziert AES-GCM den versionsgebundenen Abschnittsnamen. Das verschlüsselte Verzeichnis bindet die Abschnittsnamen an die IVs der konkreten Blöcke. Der Leser prüft Verzeichnis und jeden Ciphertext vor der Freigabe. Ein V3-Backup mit entfernten Kennzeichen lässt sich nicht als V2 entschlüsseln.
- Header und Blöcke werden in derselben IndexedDB-Transaktion geschrieben. Die erwartete Header-Revision wird in der Transaktion geprüft. Schreiben aus veralteten Tabs schlagen fehl. Änderungen erscheinen im UI erst nach dem Commit.
- Unveränderte Anhänge werden nur nach vorheriger erfolgreicher Entschlüsselung oder erfolgreichem Commit wiederverwendet. Kennwortwechsel verschlüsselt den vollständigen Bestand mit neuem Salz und neuem Schlüssel. Beim Sperren werden OCR-Eingaben und temporäre Vorschauen verworfen.
- Alte V1-/V2-Umschläge behalten ihre ursprünglichen Integritätsgrenzen. Nach erfolgreicher Anmeldung wird ein neuer V3-Umschlag geschrieben. Fehlende Header bei vorhandenen Blöcken führen zu einer Speicherfehlermeldung. Ein leerer Tresor wird in diesem Fall nicht angeboten.
- Export erzeugt verschlüsseltes JSON. Prüfung und Import authentifizieren die Sicherung und prüfen die Grundstruktur. Beim Import wird der aktuelle Tresor erst nach Bestätigung atomar ersetzt. JSON-Import und Entschlüsselung eines gesamten Archivs benötigen während der Wiederherstellung zusätzlichen Arbeitsspeicher.

## Prüfumfang und Grenzen

Die Regression umfasst falsche Kennwörter, V1- und Build-7-Migration, manipulierte Sicherungsteile, entfernte Verzeichnisse, gemischte Generationen, einen erzwungenen Transaktionsabbruch und einen kollidierenden zweiten Tab. Ein kryptografisch vollständiger, älterer Sicherungsstand kann absichtlich wiederhergestellt werden. Revisionen verhindern konkurrierende Schreibvorgänge, sie bilden kein externes Rollback-Protokoll. Browser löschen lokale Daten bei Profilwechsel, manueller Bereinigung oder unter Speicherdruck unter Umständen vollständig. Nur eine getrennt aufbewahrte Sicherung kann dieses Szenario abdecken.

Es gab kein externes Sicherheitsaudit. Passkey-PRF, Kennwortwechsel unter realen Android-Speicherbedingungen, Hintergrundprozessabbruch und mehrere Browserprofile gehören in die manuelle Abnahme. Browser, OS und Bibliotheken bleiben Teil der Vertrauensbasis.
