# Lernkarten (Karteikarten mit Wiederholung)

Ab LT4-Docs v1.18.0 (Client-App 0.7.0) gibt es den Block **Lernkarten**. Er funktioniert wie ein
Karteikasten: Karten, die man kann, kommen seltener, schwierige Karten öfter.

## Einfügen und bearbeiten

- Im Editor `/lernkarten` (auch `/karteikarten`, `/vokabeln`, `/flashcards`) tippen.
- Im Dialog pro Karte **Vorderseite** und **Rückseite** eintragen. Enter in der letzten Rückseite legt eine
  neue Karte an.
- **Viele Karten einfügen**: eine Karte pro Zeile, getrennt durch `;`, Tab (aus Excel kopiert), ` - ` oder `=`.
  Beispiel: `der Hund ; the dog`
- **Seiten tauschen** dreht alle Karten um.
- **Abfragen**: Vorderseite → Rückseite, umgekehrt oder in beide Richtungen (Lernstand zählt dann je Richtung).
- **Neue Karten pro Runde**: begrenzt bei großen Stapeln, wie viele neue Karten pro Runde dazukommen (0 = alle).
- **Lernstand speichern**: pro Person (Standard) oder gar nicht (nur üben).

Bis zu 300 Karten pro Block.

## Lernen

Alle mit Leserecht können lernen. **Lernen starten** fragt die heute fälligen Karten und die neuen Karten ab.
Karte anklicken (oder Leertaste) dreht sie um, dann bewerten:

| Knopf | Taste | Wirkung |
|---|---|---|
| Nicht gewusst | 1 | zurück in Fach 1, kommt in derselben Runde gleich nochmal |
| Unsicher | 2 | bleibt im Fach, morgen wieder |
| Gewusst | 3 | ein Fach weiter |

Wiederholung nach Fach: 1 → nach 1 Tag, 2 → 3 Tage, 3 → 7 Tage, 4 → 14 Tage, 5 → 30 Tage (gilt als gelernt).
Eine Karte, die man heute einmal nicht wusste, kommt trotz "Gewusst" erst morgen wieder.

**Alle Karten üben** fragt alle Karten in zufälliger Reihenfolge ab und ändert den Lernstand nicht.
**Lernstand zurücksetzen** legt alle eigenen Karten wieder an den Anfang.

## Speicherung und offline

- Web: Lernstand pro Person auf dem Server (Tabelle `lt4_flashcard_progress`) und zusätzlich im Browser.
  Wer offline (PWA) lernt, behält den Stand im Browser; beim nächsten Öffnen mit Verbindung wird er pro Karte
  mit dem Server zusammengeführt (der zuletzt gelernte Stand gewinnt). So passt es auch über mehrere Geräte.
- Client-App: Lernstand bleibt auf dem Gerät, komplett ohne Internet. Karten wandern mit der Seite
  (.lt4docs / Server-Import).
- Gastlinks und ohne Anmeldung: nur im Browser.

## Lernstand aller (Lehrkräfte)

Wer die Seite bearbeiten darf, sieht über das Diagramm-Symbol:

- **Pro Person**: Fortschritt in %, Karten pro Fach, heute fällige Karten, Runden, zuletzt gelernt; Lernstand
  einzelner Personen zurücksetzen; wer noch nicht angefangen hat.
- **Schwierigste Karten**: wie oft jede Karte nicht gewusst wurde.

## Export

Word-, HTML- und Markdown-Export zeigen die Karten als Liste bzw. Tabelle Vorderseite/Rückseite.
