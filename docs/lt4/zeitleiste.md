# Zeitleiste (Projektplan)

Die **Zeitleiste** ist eine Ansicht der Datenbanken (Bases), wie Tabelle, Kanban, Kalender und
Wochenplan. Jeder Eintrag ist ein **Balken über der Zeit**, ein Eintrag mit nur einem Datum ein
**Meilenstein** (◆). Pfeile zeigen **Abhängigkeiten** („B beginnt erst, wenn A fertig ist“).

Docmost 0.98.1 hat eine Timeline-Ansicht nur in der kostenpflichtigen Enterprise-Version (Ordner `ee`).
Die LT4-Zeitleiste ist **eigenständig neu gebaut** (AGPL-3.0), kein Enterprise-Code.

## Einfügen

- Im Editor `/zeitleiste` (oder `/timeline`, `/gantt`, `/projektplan`) tippen: legt eine eingebettete
  Datenbank mit den Spalten Name, Zeitraum, Status und Zuständig an. Die Ansicht „Zeitleiste“
  färbt die Balken nach Status.
- Auf einer leeren Seite gibt es dafür den Knopf „Zeitleiste“.
- In jeder vorhandenen Datenbank: **+** neben den Ansichten › **Zeitleiste**. Fehlt eine
  Datums-Spalte, bietet die Ansicht an, eine anzulegen.

## Bedienen

- **Verschieben**: Balken ziehen. Beginn und Ende wandern mit, Uhrzeiten bleiben erhalten.
- **Beginn oder Ende ändern**: am linken bzw. rechten Rand des Balkens ziehen.
- **Einplanen**: Einträge ohne Datum stehen trotzdem in der Liste. In ihrer Zeile ziehen setzt
  einen Zeitraum, ein einfacher Klick einen Meilenstein.
- **Öffnen**: Klick auf den Balken oder den Namen links zeigt alle Spalten des Eintrags.
- **Abhängigkeit anlegen**: Beim Darüberfahren erscheint rechts am Balken ein Punkt. Den Punkt auf
  einen anderen Eintrag ziehen. Kreise (A → B → A) werden verhindert.
- **Abhängigkeit entfernen**: Pfeil anklicken › „Abhängigkeit entfernen“ (oder Entf-Taste).
- **Konflikte**: Beginnt ein Nachfolger, bevor der Vorgänger fertig ist, wird der Pfeil rot
  gestrichelt und oben steht die Anzahl. Ein Meilenstein am letzten Tag des Vorgängers ist in Ordnung.
- **Rückgängig**: Knopf neben „Heute“ oder **Strg+Z** (die letzten 30 Änderungen dieser Sitzung).
- **Zoom**: Tage, Wochen (KW), Monate oder Jahr (Quartale). Die Wahl merkt sich jeder Browser
  selbst. **Heute** springt zur roten Linie für den heutigen Tag.
- **Reihenfolge**: Namen links am Griff ziehen (nur ohne Sortierung). In eine andere Gruppe
  gezogen, ändert sich auch der Gruppenwert.
- Suche, Filter, Sortierung und „Eigenschaften“ funktionieren wie in den anderen Ansichten. Die
  ersten beiden sichtbaren Spalten (z. B. Status, Zuständig) stehen neben dem Balken.

Wer nur lesen darf, sieht die Zeitleiste, kann zoomen und Einträge öffnen, aber nichts verschieben.

## Einstellungen der Ansicht

Klick auf den Namen der aktiven Ansicht („Zeitleiste“):

| Einstellung | Bedeutung |
|---|---|
| Datumseigenschaft | Datums-Spalte für Beginn (und Ende, wenn sie einen Zeitraum enthält) |
| Enddatum | optional eine eigene Datums-Spalte für das Ende (z. B. „Beginn“ + „Abgabe“) |
| Gruppieren nach | Auswahl-Spalte, z. B. Phase oder Gruppe; Gruppen lassen sich einklappen |
| Färben nach | Auswahl-Spalte für die Balkenfarbe (sonst Farbe der Gruppe, sonst blau) |
| Abhängige Einträge mitverschieben | Wird ein Eintrag später oder länger, rutschen Nachfolger (und deren Nachfolger) so weit nach hinten, dass kein Konflikt entsteht |

## Technik

- Neuer Ansichtstyp `timeline`, neue Vorlage `timeline`. Keine Migration: Abhängigkeiten stehen in
  der Ansichts-Konfiguration (`dependencies: [{from, to}]`, höchstens 1000), dazu `endPropertyId`,
  `shiftDependents`, `timelineScale`. Der Server prüft alles in `sanitizeViewConfig`.
- Code: `apps/client/src/lt4/base/components/timeline/timeline-view.tsx`,
  Rechenteil `apps/client/src/lt4/base/timeline.utils.ts` (mit Tests `timeline.test.ts`).
- Die Client-App nutzt dieselbe Ansicht (auch offline), Slash-Befehl „Zeitleiste“.
