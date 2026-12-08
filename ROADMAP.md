# Roadmap nach FinanceHub V3.0 RC3

## Vor produktiver Freigabe

- [ ] Die Android-Abnahme auf einem aktuellen und auf einem leistungsschwächeren physischen Gerät durchführen. Kamera, Gerätesperre, Passkeys, Prozessabbruch, PWA-Update und Speicherdruck bleiben offen.
- [ ] Eine unabhängige Sicherheitsprüfung durchführen. Backup und Kennwortwechsel mit unterbrochenen Browserprozessen und speicherarmen Geräten testen.
- [ ] Aus den synthetischen Testfällen ein reproduzierbares Regressionskorpus pflegen. Handschrift, Mischsprachen, stark zerrissene Texte, dunkle Kanten und mehrseitige gescannte PDFs brauchen zusätzliche echte Bild-OCR-Tests.

## Tresor und Performance

- [ ] Volltext und Dokumentmetadaten getrennt von den Buchungsdaten paginiert entschlüsseln, wenn Archive mit sehr langen OCR-Texten an die Speichergrenze geraten. RC3 lädt den vollständigen Metadatenindex für Suche und Summen. Dateibytes lädt es einzeln.
- [ ] Backup und Kennwortwechsel mit einem authentifizierten Stromformat verarbeiten. Aktuell müssen Export, Import und vollständige Integritätsprüfung mit dem gesamten Archiv umgehen.
- [ ] Größere und unterschiedlich verteilte Archive auf Android messen. Zusätzlich Langzeitbetrieb, wiederholte Suchanfragen, deaktivierten Speicherzugriff und Origin-Bereinigung prüfen.

## Finanzen und Dokumente

- [ ] Gutschriften auf mehrere Rechnungen aufteilen und Sammelzahlungen auf mehrere Belege zuordnen. RC3 ordnet eine Gutschrift einer Zielrechnung zu und erlaubt mehrere Zahlungen je Rechnung.
- [ ] Bei Kreditplänen Soll-/Ist-Restschuld mit Rückständen, variablen Zinsen, Gebühren und Anschlussfinanzierung modellieren. Die Prognose berücksichtigt künftige Plantermine und explizit verknüpfte Buchungen. Vergangene ungebuchte Raten werden nicht als Rückstand angenommen. Bei Belegen ohne bereits eindeutig kreditverknüpfte Buchung bleibt ein möglicher Abgleich mit dem Kreditplan manuell.
- [ ] Immobilien um Betriebskostenabrechnung, Leerstand, Abschreibung und objektspezifische Kreditkennzahlen erweitern. RC3 zeigt Ist-Cashflow und Rendite bezogen auf Anschaffungskosten, ohne Hochrechnung oder Steuerberechnung.
- [ ] Fahrzeugkosten mit datierter Kilometerhistorie und Vertragsdokumente mit vollständiger Zuordnungshistorie ergänzen.
- [ ] Fremdwährungen mit expliziter Währung und bestätigtem Umrechnungskurs modellieren. RC3 hält Fremdwährungsbeträge zur manuellen Prüfung zurück.
- [ ] PDF- und OCR-Bibliotheken regelmäßig aktualisieren und Bibliothekstests mit alten Android-Versionen ausführen.
