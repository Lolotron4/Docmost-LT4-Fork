# Stundenplan und Dienstplan (Wochenplan)

Der **Wochenplan** ist eine Ansicht der Datenbanken (Bases), wie Tabelle, Kanban und Kalender.
Er zeigt Einträge in einem Raster: **Spalten = Tage**, **Zeilen = Stunden oder Schichten**.

- **Stundenplan** (jede Woche gleich): Spalten sind die Optionen einer Auswahl-Spalte „Tag“
  (Mo–Fr, beliebig erweiterbar, z. B. um „Sa“).
- **Dienstplan** (mit Datum): Spalten sind die Tage einer echten Kalenderwoche, oben blättert man
  Woche für Woche (KW-Anzeige, „Diese Woche“).

## Einfügen

- Im Editor `/stundenplan` oder `/dienstplan` tippen: legt eine eingebettete Datenbank mit
  passenden Spalten und fertig eingerichteter Wochenplan-Ansicht an.
  - Stundenplan: Fach, Tag (Mo–Fr), Stunde (1.–8. mit Uhrzeiten), Raum, Lehrkraft.
  - Dienstplan: Person, Datum, Schicht (Früh 06–14, Spät 14–22, Nacht 22–06), Aufgabe.
- Auf einer leeren Seite gibt es dafür auch die Knöpfe „Stundenplan“ und „Dienstplan“.
- In jeder vorhandenen Datenbank: **+** neben den Ansichten › **Wochenplan**. Ein kurzer
  Einrichtungsschritt fragt nach Art (jede Woche gleich / mit Datum), der Tag- bzw. Datums-Spalte
  und der Zeilen-Spalte. Fehlende Spalten legt er auf Wunsch an, mit Vorlagen
  *Schulstunden (8 × 45 Min.)*, *Schichten* oder *Stündlich (8–20 Uhr)*.

## Bedienen

- **Neuer Eintrag**: in einer leeren Zelle auf **+** klicken (erscheint beim Darüberfahren).
  Tag, Stunde bzw. Datum sind dann schon gesetzt.
- **Verschieben**: Karte in eine andere Zelle ziehen. Mit gedrückter **Strg-** (oder Alt-)Taste
  beim Loslassen wird kopiert, z. B. für eine Doppelstunde.
- **Öffnen**: Klick auf eine Karte zeigt alle Spalten des Eintrags.
- **Vorwoche übernehmen** (Dienstplan): kopiert alle Einträge der Vorwoche in die gezeigte Woche.
  Schon vorhandene gleiche Einträge werden übersprungen, mehrfaches Klicken erzeugt also keine
  Doppelten.
- **Stunden/Schichten bearbeiten**: Zeilen umbenennen, Uhrzeiten (24-Stunden-Format, „8“ oder
  „1435“ wird ergänzt), Reihenfolge, Zeilen hinzufügen oder löschen. Schichten über Mitternacht
  (22:00–06:00) gehen.
- **Heute** ist farbig hinterlegt, die **aktuelle Stunde/Schicht** zusätzlich umrandet.
- Suche, Filter (z. B. nur eine Lehrkraft oder eine Person) und „Eigenschaften“ (welche Spalten
  auf den Karten stehen) funktionieren wie in den anderen Ansichten.

## Einstellungen der Ansicht

Klick auf den aktiven Ansichts-Reiter (z. B. „Stundenplan“):

- **Art**: jede Woche gleich oder mit Datum.
- **Tag-Spalte** bzw. **Datumseigenschaft**, **Zeilen (Stunden oder Schichten)**.
- **Färben nach**: Auswahl-Spalte, deren Farben die Karten bekommen. Ohne Auswahl bekommt jeder
  verschiedene Titel (z. B. jedes Fach) automatisch eine eigene Farbe.
- **Wochenende zeigen** (nur mit Datum).

Wer nur lesen darf, kann sich die Ansicht für sich umstellen; gespeichert wird das nicht.

## Technik

- Neue Ansichtsart `schedule` (Server: `VIEW_TYPES` in `apps/server/src/lt4/base/base.util.ts`),
  Einstellungen in der Ansichts-Konfiguration: `scheduleMode`, `dayPropertyId`, `datePropertyId`,
  `slotPropertyId`, `slotTimes` (Option → Uhrzeit), `colorPropertyId`, `showWeekend`.
  Keine neue Tabelle, keine Migration.
- Zeilen sind die Optionen einer Auswahl-Spalte, darum sieht man Tag und Stunde auch in der
  Tabelle und kann danach filtern und sortieren.
- Vorlagen `timetable` und `roster` für `/api/bases/create` und `/api/bases/convert`.
- Oberfläche `apps/client/src/lt4/base/components/schedule/schedule-week.tsx`, Logik
  `apps/client/src/lt4/base/schedule.utils.ts` (Tests `schedule.test.ts`). Die Client-App nutzt
  dieselbe Ansicht, auch offline (Vorlagen in `apps/client-app/src/base/local-base.ts`).
