# Roadmap nach FinanceHub V3.0 RC2

## Vor einer Freigabe

- [ ] Den RC anhand der manuellen Android-Checkliste auf mindestens einem aktuellen und einem älteren Gerät abnehmen. Kamera, Prozessverlust, Gerätesperre, Passkeys und Speicherdruck sind bisher nicht real geprüft.
- [ ] V3-Backup und Migration mit größeren, unterschiedlichen Foto- und PDF-Archiven prüfen. Streaming-Import mit geringerem Spitzenverbrauch und eine unabhängige Sicherheitsprüfung einplanen.
- [ ] Auf dem RC2-Testbestand aufbauen. Das Ziel von mindestens 300 aussagekräftigen Fällen ist offen. Die fehlenden Fälle nach Fehlermodellen und Nutzungsabläufen ergänzen, nicht durch Kombinationen ohne neue Aussage.
- [ ] Den PWA-Wechsel zwischen RC1 und RC2 mit intaktem und beschädigtem Cache auf physischen Geräten testen. Mehr Geräteprofile und unabhängige Chromium-Versionen abdecken.

## Dokumente und Zahlungen

- [ ] Beleuchtung, Drehung, mehrere Dokumente im Bild, Handschrift und unterschiedliche Tabellenformen mit einem lizenzierten synthetischen Korpus abdecken. Weitere echte OCR-Tests für gescannte PDFs, Sprachmischung und Konflikte zwischen Seiten.
- [ ] Probabilistische Feldkalibrierung anhand gelabelter Daten untersuchen. RC2 zeigt übereinstimmende, einzelne, widersprüchliche und manuell bearbeitete Evidenz.
- [ ] Abgleich von Teilzahlungen, Sammelzahlungen, mehreren Konten, Gutschriften und wiederholten CSV-Importen erweitern. Die derzeitige Zuordnung arbeitet konservativ mit einem Rechnungsbetrag und einer Ausgabe.
- [ ] Vollständige Bearbeitung und nachvollziehbare Änderungshistorie für bestehende Dokumentzuordnungen ergänzen. Mehrere Vorschläge und Umlagerung zwischen Objekten explizit in der Oberfläche abbilden.

## Finanzen, Fahrzeuge und Immobilien

- [ ] Kreditpläne bearbeiten und archivieren. Soll-/Ist-Zahlungen, variable Zinssätze, Gebühren und konkrete Anschlussfinanzierungen modellieren. Kreditpläne nach expliziter Zuordnung und Doppelzählungsprüfung in die Liquiditätsprognose integrieren.
- [ ] Für Fahrzeuge eine datierte Kilometerhistorie und getrennte Zeitreihen für Versicherung, Steuer und Werkstatt anlegen. RC2 verwendet die erfassten Kilometerstände und die zugeordneten Buchungen für Kosten pro Kilometer.
- [ ] Immobilienauswertungen zu Umlagen, Leerstand, Betriebskostenabrechnung, Instandhaltung und Darlehensrestschulden bündeln. Die aktuelle Rendite ist Cashflow im ausgewählten Jahr geteilt durch Anschaffungskosten, ohne Hochrechnung. Kreditpläne und manuelle Bewertungen sind getrennt sichtbar.
- [ ] Vertragsdokumente direkt je Vertrag durchsuchen und historisierte Statusänderungen ergänzen. Zuordnungen werden bisher bei der Erfassung bestätigt. Benachrichtigungen außerhalb der App sind nicht vorgesehen.
- [ ] Fixkostenregeln für Unterbrechungen, abweichende Zahlungstage und versionierte Kategorieänderungen weiterentwickeln. Liquiditätsannahmen für unregelmäßige Einnahmen und Szenarien ergänzen.

## Last und Wartbarkeit

- [ ] Archivlast mit echten Dateistrukturen in mehreren Größenklassen sowie Kalt-/Warmläufen auf Android vergleichen. Datensatzgröße und Wiederholungszahl immer dokumentieren.
- [ ] Das vollständige Entschlüsseln großer Archive beim Öffnen durch bedarfsgesteuertes Laden von Anhängen und getrennten Metadatenindex ersetzen, sobald Migration und Rollback verlässlich getestet sind.
- [ ] Die bisherige Inline-Anwendung in weitere testbare Module aufteilen und die Auslieferung von OCR/PDF-Abhängigkeiten mit dokumentierten Aktualisierungsprüfungen versehen.
