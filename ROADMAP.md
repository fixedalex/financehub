# FinanceHub V3.1

## Im Release-Kandidaten

- [x] Immobilienplanung pro Wohneinheit mit Mietverlauf, Leerstand, Rücklagen, Kreditdienst, Cashflow und Renditen. Verkaufsszenarien mit Stichtagsrestschuld und expliziten Gebühren.
- [x] Annuitäten, verbindlich hinterlegte Zinswechsel, Zinsbindung, Sondertilgungen und Anschlussraten. Übernahme der geplanten Zahlungsströme in die Liquiditätsrechnung.
- [x] Manuelles Depot mit FIFO, datierten Kursen, Dividenden, Anlageklassen, Wertverlauf und offen ausgewiesenen Kurslücken.
- [x] Langfristige Szenarien mit Jahresannahmen, Liquiditätsengpässen, größeren Ausgaben und separat verfolgten Sparzielen.
- [x] Bestätigbare Objekt- und Vertragsvorschläge, begründete Dublettenerkennung und gesonderte OCR-Betragsangaben für Steuern und Versicherungsleistungen.
- [x] Konfigurierbare Übersicht, eigener Planungsbereich und lokal verschlüsselte Speicherung.
- [x] Separater V3.1-Tresor, Kopie des V3.0-Altbestands, bedarfsgesteuerte Anhänge und Export mit verifizierten Anhanggruppen.

## Vor einer Freigabe auf main

- [ ] Android-Abnahme auf vorhandener Installation für Kamera, Launcher, Passkeys, Prozessabbruch, Speicherdruck und echte Dateiauswahl ausführen. Die Messungen am Emulator-Viewport ersetzen diese Prüfung nicht. [Checkliste](docs/V3.1-ANDROID.md)
- [ ] Mit einem V3.0-Backup den Rollback auf dem Zielgerät wiederholen. Keine parallelen Änderungen in alten und neuen Fenstern beim Update vornehmen. [Sicherheitsanalyse](docs/V3.1-SECURITY.md)
- [ ] Externe Sicherheitsprüfung einholen. Freigabe zum Übernehmen auf `main` einholen.

## Nächste Entwicklung

- [ ] Immobilien um Betriebskostenabrechnung je Einheit, differenzierte Rücklagenentnahmen, datierte Aufnahme neuer Wohneinheiten, Steuern, Abschreibung und Mehrjahresvergleich nach Gesamtrendite erweitern. Verkauf rechnet vor Steuern. Der Kreditrest zum simulierten Stichtag basiert auf Planraten. Das Modell nimmt an, dass ein explizit verknüpfter Kredit bereits finanziert ist.
- [ ] Kreditplanung um Soll-/Ist-Restschuld, Rückstände vor dem Prognosestart, Gebühren, variable Referenzzinsregeln und explizite Kredit-Auszahlungen ergänzen. Anschlussfinanzierungen modellieren derzeit eine Änderung am bestehenden Restschuldplan. Vergleiche zeigen Ergebnisse gespeicherter Alternativen jeweils separat.
- [ ] Depot um Fremdwährungen, Steuerkonventionen, Splits, Stücküberträge und automatische Überleitung bestätigter Depotbuchungen ins Finanzmodell erweitern. Die bestehende Vermögensliste bleibt separat. Dividendenprognosen verwenden eine manuelle jährliche Annahme je Stück.
- [ ] Szenarien um Steuerannahmen, differenzierte Inflation, Risikobänder, taggenaue Reihenfolge von Ein- und Auszahlungen und automatische Übernahme planmäßiger Immobilienmieten erweitern. Sparzielprüfung erfolgt nach dem Monatsabschluss. Vergleichshorizonte sind für einen direkten Vergleich identisch zu wählen.
- [ ] Streaming für Import, Erstmigration und Kennwortwechsel ergänzen. Lange OCR-Metadaten separat paginieren. Derzeit bleiben Volltextmetadaten für die lokale Suche im entsperrten Speicher. Erstmigration kopiert den vollständigen Bestand. Mehrere Gigabyte und echte Android-Speichergrenzen sind offen.
- [ ] OCR auf Handschrift, Mischsprachen, stark beschädigte Dokumente und weitere mehrseitige Scan-PDFs testen. Feldbewertungen bleiben heuristisch. Sammelbelege und unklare Objektangaben brauchen manuelle Prüfung.
- [ ] Mehrzeilige Einträge für Mieten, Depotbewegungen und Finanzierungstermine durch mobile Tabellenformulare ergänzen. Die Eingaben bleiben im RC zeilenbasiert. Reihenfolge der Übersichtsbausteine bleibt fest.
- [ ] Fahrzeugkosten mit datierter Kilometerhistorie und Vertragsdokumente mit vollständiger Zuordnungshistorie ergänzen. Gutschriften auf mehrere Rechnungen und Sammelzahlungen auf mehrere Belege verteilen.
