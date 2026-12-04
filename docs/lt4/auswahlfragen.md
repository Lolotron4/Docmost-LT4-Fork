# Auswahlfragen (Single und Multiple Choice)

Ein Block mit einer oder mehreren Fragen zum Ankreuzen, z. B. für Übungen, Tests, Umfragen in der Klasse oder Gruppenarbeiten. Pro Frage lässt sich wählen:

- **Single Choice**: genau eine Antwort ist richtig (runde Auswahlknöpfe).
- **Multiple Choice**: mehrere Antworten können richtig sein (Kästchen). Eine Frage zählt nur als richtig, wenn genau alle richtigen Antworten angekreuzt sind.

## Einfügen und bearbeiten

1. Im Editor `/` tippen und **Single Choice** oder **Multiple Choice** wählen (Suchbegriffe: auswahl, quiz, frage, ankreuzen, test).
2. Der Bearbeiten-Dialog öffnet sich:
   - Titel und Anweisung (z. B. „Kreuze die richtige Antwort an.“)
   - pro Frage: Fragetext, Umschalter Single/Multiple Choice, Antworten mit Haken für **richtig**, optionale **Erklärung** (erscheint zusammen mit der Lösung)
   - Enter in der letzten Antwortzeile legt eine neue Antwort an; Fragen lassen sich verschieben, duplizieren und löschen
   - **Single-Choice-Frage hinzufügen** / **Multiple-Choice-Frage hinzufügen** für weitere Fragen im selben Block
3. Später ändert man den Block über den Stift oben rechts (nur mit Schreibrecht auf der Seite). Leere Antwortzeilen werden beim Speichern entfernt; der Dialog warnt, wenn eine Frage keine richtige Antwort oder weniger als zwei Antworten hat.

Einstellungen im Dialog:

| Einstellung | Wirkung |
|---|---|
| Antworten speichern | wie beim Lückentext, siehe unten |
| Antworten mischen | Antworten in fester, aber nicht eingegebener Reihenfolge (für alle gleich) |
| Lesende dürfen ihre Antworten prüfen | Knopf **Prüfen**: grün/rot je Antwort und Frage, „x von y richtig“ |
| Lesende dürfen die Lösung anzeigen | Knopf **Lösung zeigen** markiert jede Antwort als *richtig* (grün) oder *falsch* (rot), auch ohne vorher anzukreuzen, und zeigt die Erklärungen (standardmäßig aus) |

## Speicherarten

Gleich wie beim [Lückentext](lueckentext.md):

| Art | Gedacht für | Verhalten |
|---|---|---|
| **Pro Person** | Übungen, Tests | Jede Person kreuzt für sich an (auch mit nur Leserecht). |
| **Für alle: Bearbeitung** | gemeinsame Abstimmung/Besprechung | Eine gemeinsame Fassung, die alle mit Zugriff zusammen ankreuzen. Änderungen anderer erscheinen nach spätestens ~10 Sekunden. |
| **Für alle: Lösungen** | Musterlösung | Ankreuzen darf nur, wer die Seite bearbeiten darf. Alle anderen sehen die Lösung sofort: jede Antwort ist als richtig oder falsch markiert, ohne dass sie etwas tun müssen. |
| **Pro Gruppe** | Gruppenarbeit | Mitglieder einer Gruppe teilen die Kreuze. Gruppen lassen sich im Dialog einschränken; wer in mehreren passenden Gruppen ist, wählt oben im Block. |
| **Nicht speichern** | wiederholtes Üben | Nach dem Neuladen ist alles leer. |

Ohne Anmeldung (Gastlinks), offline oder in der Desktop-/Android-App bleiben die Kreuze nur in diesem Browser bzw. auf diesem Gerät.

## Ergebnisse

Wer die Seite bearbeiten darf, sieht oben im Block das Diagramm-Symbol **Ergebnisse** mit zwei Ansichten:

- **Pro Frage**: wie oft jede Antwort gewählt wurde (Balken, richtige Antworten grün mit Haken), wie viele die Frage beantwortet bzw. richtig haben.
- **Pro Person / Pro Gruppe**: richtige und beantwortete Fragen, wie oft geprüft wurde, letzte Änderung. Ein Klick auf eine Zeile zeigt die gewählten Buchstaben je Frage (Lösung beim Darüberfahren). Darunter steht, wer noch nicht geantwortet hat. Einzelne Antworten lassen sich löschen.

Ausgewertet wird immer gegen den gespeicherten Seiteninhalt. Wer nachträglich eine Lösung korrigiert, sieht die Punkte sofort neu berechnet.

## Hinweise

- Die Lösungen stehen im Seiteninhalt. Für Prüfungen mit hohem Einsatz ist der Block nicht gedacht.
- Word-, HTML- und Markdown-Export sowie die Suche enthalten Fragen und Antworten mit leeren Kästchen (☐), keine Lösungen.
- Technisch nutzen Auswahlfragen dieselbe Tabelle und Schnittstelle wie der Lückentext (`lt4_cloze_answers`, `/api/cloze/*`). Gespeichert wird pro beantworteter Frage `FrageId=AntwortId,AntwortId`, darum bleiben Antworten richtig zugeordnet, wenn Fragen oder Antworten umsortiert werden. Eine kopierte Block-Kopie bekommt eine neue ID und startet leer.
