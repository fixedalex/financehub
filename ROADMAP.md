# Roadmap nach Vorbereitung von FinanceHub V3.0

## Vor produktiver Freigabe

- [ ] Die [Android-Abnahme](docs/V3.0-ANDROID.md) auf einem vorhandenen PWA-Setup durchführen. Launcher, Kamera, Passkeys, Prozessabbruch und Speicherdruck bleiben physisch zu prüfen.
- [ ] Ausdrückliche Freigabe für die vorbereitete Übernahme auf `main` erteilen. Danach den Pages-Build und den regulären Wechsel an der bestehenden URL gemäß [Freigabeanleitung](docs/V3.0-RELEASE.md) kontrollieren.
- [ ] Eine unabhängige Sicherheitsprüfung einplanen. Den vollständigen Rollback mit einer separat aufbewahrten, verifizierten V2.3.0-Sicherung auf dem Zielgerät wiederholen.
- [ ] Das synthetische Korpus um Handschrift, Mischsprachen, stark zerrissene Texte und weitere mehrseitige Scan-PDFs ergänzen. Die 50 neuen Bildfälle werden automatisch geprüft.

## Tresor und Performance

- [ ] Volltext und Dokumentmetadaten getrennt von den Buchungsdaten paginiert entschlüsseln, wenn Archive mit sehr langen OCR-Texten an die Speichergrenze geraten. RC3 lädt den vollständigen Metadatenindex für Suche und Summen. Dateibytes lädt es einzeln.
- [ ] Backup und Kennwortwechsel mit einem authentifizierten Stromformat verarbeiten. V3.0 authentifiziert Anhänge einzeln, liest den verschlüsselten JSON-Umschlag aber vollständig ein.
- [ ] Größere und unterschiedlich verteilte Archive auf Android messen. Zusätzlich Langzeitbetrieb, wiederholte Suchanfragen, deaktivierten Speicherzugriff und Origin-Bereinigung prüfen.

## Finanzen und Dokumente

- [ ] Gutschriften auf mehrere Rechnungen aufteilen und Sammelzahlungen auf mehrere Belege zuordnen. RC3 ordnet eine Gutschrift einer Zielrechnung zu und erlaubt mehrere Zahlungen je Rechnung.
- [ ] Bei Kreditplänen Soll-/Ist-Restschuld mit Rückständen, variablen Zinsen, Gebühren und Anschlussfinanzierung modellieren. Die Prognose berücksichtigt künftige Plantermine und explizit verknüpfte Buchungen. Vergangene ungebuchte Raten werden nicht als Rückstand angenommen. Bei Belegen ohne bereits eindeutig kreditverknüpfte Buchung bleibt ein möglicher Abgleich mit dem Kreditplan manuell.
- [ ] Immobilien um Betriebskostenabrechnung, Leerstand, Abschreibung und objektspezifische Kreditkennzahlen erweitern. RC3 zeigt Ist-Cashflow und Rendite bezogen auf Anschaffungskosten, ohne Hochrechnung oder Steuerberechnung.
- [ ] Fahrzeugkosten mit datierter Kilometerhistorie und Vertragsdokumente mit vollständiger Zuordnungshistorie ergänzen.
- [ ] Fremdwährungen mit expliziter Währung und bestätigtem Umrechnungskurs modellieren. RC3 hält Fremdwährungsbeträge zur manuellen Prüfung zurück.
- [ ] PDF- und OCR-Bibliotheken regelmäßig aktualisieren und Bibliothekstests mit alten Android-Versionen ausführen.
