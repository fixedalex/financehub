# FinanceHub V3.0 RC3

- Der Tresor liest beim Entsperren Metadaten, Volltext und die Liste vorhandener Schlüssel. Anhänge bleiben bis zur Verwendung im verschlüsselten IndexedDB-Speicher. Normale Buchungsänderungen lesen und verschlüsseln bestehende Anhänge nicht erneut.
- Anhangzugriff, Export und Kennwortwechsel prüfen Revision und authentifizierte Blöcke. Der lokale Umschlag und das Sicherungsformat bleiben mit RC2 kompatibel.
- Rechnungen unterstützen mehrere Zahlungen, bestehende Buchungszuordnungen und datierte Ratenpläne. Gutschriften lassen sich ohne Geldbewegung anrechnen. Erstattungen werden als eigene Einnahme gebucht. Ein erwarteter Erstattungseingang geht erst nach Eingabe eines bestätigten Datums in die Prognose ein.
- Die Liquiditätsprognose enthält geplante Kreditraten und Sondertilgungen. Explizit zugeordnete Buchungen decken den Planbetrag ganz oder teilweise ab. Die Buchung selbst wird weiterhin als tatsächliche Bewegung berücksichtigt.
- Die Immobilienauswertung zeigt Mieten, Erstattungen, Kostenarten, Schuldendienst, Cashflow und Renditen auf Anschaffungskosten. Restschulden sind errechnete Planwerte. Wohneinheiten und die manuelle Wertentwicklung bleiben an die Immobilie gebunden.
- OCR verarbeitet zusätzliche gedrehte Aufnahmen, vergleicht mehrere Durchläufe und berücksichtigt weitere Beschriftungen für Gutschrift und Erstattung. Betragswidersprüche, explizite Fremdwährungen und ungültige Beträge bleiben ohne übernommene Summe.
- Neue Node- und Browser-Tests prüfen Rundungen, Buchungszuordnungen, Sicherheitsgrenzen und synthetische Dokumentvarianten. Die Vergleichslast verwendet PDFs, JPEGs und PNGs in verschiedenen Größen.

[Roadmap und verbleibende Grenzen](../ROADMAP.md)
