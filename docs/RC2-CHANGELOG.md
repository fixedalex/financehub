# FinanceHub V3.0 RC2

- **Tresor und Backup.** Neuer V3-Umschlag mit versionsgebundenen AES-GCM-Daten. Authentifizierte Migration, atomarer Commit, Schutz vor veralteten Tabs, Wiederverwendung unveränderter Anhänge und blockweiser Aufbau des Backup-Blobs.
- **Dokumente.** Feldbezogene OCR-Evidenz, Zurückhalten widersprüchlicher Beträge, weitere Helligkeits- und Schärfepässe sowie uncropped Fallback. Allgemeine Kategorisierung ohne Händlerliste. Mehrwortsuche über Archivtext und Metadaten, mit Normalisierung und 50 Einträgen pro Seite.
- **Buchungen und Liquidität.** Index für eindeutige Rechnungszuordnung, Entfernung alter Dokumentreferenzen beim Löschen und lokal gelernte Kategorien auf explizite Bestätigung. Planung mit 12, 24 oder 60 Kalendermonaten sowie getrennten Buchungen, Wiederholungen, Verträgen und Rechnungen.
- **Objekte.** Immobilien und Wohneinheiten mit zugeordneten Buchungen, datierten Bewertungen, Jahres-Cashflow und Anschaffungskostenrendite. Kreditpläne mit fixem Zins, monatlicher Rundung und Sondertilgungen. Fahrzeuge mit Anschaffungskosten und Kosten pro Kilometer aus zugeordneten Ausgaben und erfasster Strecke.
- **Verträge.** Zahlungsbeginn, Ende, Kündigungsfrist, datierte Beitragsänderungen, eine optionale bestehende Buchungsregel sowie Fahrzeug- und Immobilienbezug. In-App-Hinweise für nahende Kündigungsfristen und Zuordnungsvorschlag anhand einer eindeutigen Vertragsreferenz.
- **Prüfung.** Node-Unit-Tests, Chromium-Browsertests, synthetische Lastprobe, Android-Abnahmecheckliste und Sicherheitsanalyse.

[Offene Aufgaben und bekannte Einschränkungen](../ROADMAP.md)
