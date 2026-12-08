# Sicherheitsanalyse für FinanceHub V3.0 RC3

## Architektur und Schlüssel

Für PBKDF2-SHA-256 bleiben 600.000 Iterationen und ein zufälliges Salz vorgeschrieben. Abschnittsinhalte bleiben mit AES-GCM-256 und zufälligem 96-Bit-IV verschlüsselt. Versionsgebundene authentifizierte Daten enthalten den jeweiligen Abschnittsnamen. Das verschlüsselte Verzeichnis bindet die Blocknamen an die erwarteten IVs. Ein langsamer oder fehlgeschlagener Anhangzugriff reduziert diese Prüfungen nicht.

Das Verfahren für bestehende V1-, V2- und V3-Daten bleibt lesbar. V1 und V2 werden nach erfolgreichem Entsperren atomar in den V3-Umschlag migriert. Der V3-Umschlag von RC2 kann direkt geöffnet werden. OCR und PDF-Verarbeitung finden mit mitgelieferten Komponenten am App-Ursprung statt.

## Prüfung auf dem jeweiligen Zugriffspfad

- **Entsperren:** Das Verzeichnis und alle geladenen Metadaten werden authentifiziert. Als Bestandssicherung gleicht die Anwendung die erwarteten Schlüssel mit den vorhandenen IndexedDB-Schlüsseln ab. Fehlende Anhänge verhindern das Öffnen des Tresors. Die Bytes vorhandener Anhänge werden dabei nicht gelesen.
- **Anhangzugriff:** Header und Ciphertext werden aus derselben Lesetransaktion gelesen. Die Anwendung verlangt die bekannte Revision und vergleicht den IV mit dem bereits authentifizierten Verzeichnis. Sie entschlüsselt mit dem erwarteten Abschnittsnamen und beendet die Ausgabe, falls der Tresor zwischenzeitlich gesperrt oder verändert wurde.
- **Schreiben:** Metadaten, Verzeichnis, neue oder gelöschte Anhänge und die neue Revision werden gemeinsam geschrieben. Ein neuer Transaktionsabbruch lässt den vorherigen Stand intakt. Bei wiederverwendeten Anhängen prüft die Transaktion deren Vorhandensein.
- **Export und Kennwortwechsel:** Lesen einen konsistenten, vollständigen Tresor der geprüften Revision. Fehlende oder beschädigte Ciphertexte brechen den Vorgang ab. Der Kennwortwechsel verschlüsselt alle Abschnitte mit neuem Salz und neuem Schlüssel. Backups behalten dabei ihr eigenes Kennwort.
- **Import:** Das Öffnen eines Backups hat keinen Lazy-Modus. Manifest, Abschnitte, Grundstruktur und neue Zahlungszuordnungen werden vollständig geprüft. Erst danach kann die atomare Wiederherstellung bestätigt werden.

## Grenzen

Ein beschädigter Ciphertext eines noch nie angeforderten Anhangs kann beim Entsperren unentdeckt bleiben. Beim Zugriff oder vollständigen Export wird die Änderung abgelehnt. Ein vollständiger älterer Tresor kann bewusst wiederhergestellt werden. Es gibt keinen externen unveränderlichen Zeitstempel zur Erkennung dieses Rollbacks. Ein gelöschtes Browserprofil kann nur mit einer getrennt erhaltenen Sicherung wiederhergestellt werden. Export, Import und Kennwortwechsel verarbeiten vollständige Archive und benötigen zusätzlichen Arbeitsspeicher. JavaScript, Browser und Ursprungsserver bleiben Teil der Vertrauensbasis. Das Audit auf echten Android-Geräten sowie eine externe Sicherheitsprüfung stehen aus.
