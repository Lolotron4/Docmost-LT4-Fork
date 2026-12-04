# Zuordnen und Reihenfolge (Drag & Drop)

Ein Block, in dem Lesende Karten mit der Maus oder dem Finger ziehen. Drei Arten:

- **Paare zuordnen**: Jedem Begriff links gehört genau eine Karte (z. B. Land → Hauptstadt, Vokabel → Übersetzung).
- **In Gruppen sortieren**: Karten in Gruppen/Kategorien einordnen, mehrere pro Gruppe (z. B. Säugetiere / Vögel / Fische).
- **Reihenfolge**: Karten in die richtige Reihenfolge bringen (z. B. Epochen, Arbeitsschritte, Zahlen).

## Einfügen und bearbeiten

1. Im Editor `/` tippen und **Paare zuordnen**, **In Gruppen sortieren** oder **Reihenfolge** wählen (Suchbegriffe: zuordnen, sortieren, reihenfolge, gruppen, quiz, übung).
2. Der Bearbeiten-Dialog öffnet sich. Oben lässt sich die Art auch später noch umschalten; vorhandene Karten bleiben dabei erhalten.
   - **Paare**: links der feste Begriff, rechts die passende Karte. Enter in der letzten Zeile legt ein neues Paar an.
   - **Gruppen**: pro Gruppe ein Name und die Karten, die hineingehören.
   - **Reihenfolge**: die Karten von der ersten bis zur letzten eingeben (mit Pfeilen umsortieren).
   - **Ablenker (optional, bei Paaren und Gruppen)**: Karten, die nirgends hingehören. Wer einen Ablenker ablegt, verliert einen Punkt.
3. Später ändert man den Block über den Stift oben rechts (nur mit Schreibrecht).

Die Karten erscheinen für Lesende gemischt, aber für alle in derselben Reihenfolge. Eine Reihenfolge-Aufgabe startet nie schon richtig sortiert.

Weitere Einstellungen: **Lesende dürfen ihre Antworten prüfen** (Karten grün/rot, „x von y richtig“) und **Lesende dürfen die Lösung anzeigen** (standardmäßig aus).

## Bedienen

- **Ziehen** mit Maus oder Finger: Karte auf den Platz neben dem Begriff, in eine Gruppe oder an eine Stelle der Liste ziehen. Zurück in die obere Ablage ziehen nimmt eine Karte wieder heraus.
- **Antippen**: erst eine Karte, dann den Platz bzw. die Gruppe antippen (praktisch auf dem Handy). Bei Paaren tauscht eine Karte den Platz mit der Karte, die schon dort liegt.
- **Reihenfolge**: zusätzlich Pfeile hoch/runter an jeder Karte.
- **Tastatur**: Tab zur Karte, Enter wählt sie aus, Tab zum Ziel, Enter legt sie ab.
- **Neu beginnen** legt alle Karten zurück.

## Speicherarten

Gleich wie beim [Lückentext](lueckentext.md) und den [Auswahlfragen](auswahlfragen.md): pro Person, für alle (Bearbeitung), pro Gruppe, nicht speichern oder **nicht speichern – nur Lösungen** (es wird nichts gespeichert, alle sehen sofort jede Karte an der richtigen Stelle). Ohne Anmeldung (Gastlinks), offline oder in der Desktop-/Android-App bleiben die Antworten nur in diesem Browser bzw. auf diesem Gerät.

## Bewertung

- **Paare / Gruppen**: ein Punkt pro richtig abgelegter Karte, minus ein Punkt pro abgelegtem Ablenker (nie unter 0).
- **Reihenfolge**: ein Punkt pro Karte an der richtigen Stelle.

## Ergebnisse

Wer die Seite bearbeiten darf, sieht oben im Block das Diagramm-Symbol **Ergebnisse**:

- **Pro Karte**: wie viele die Karte richtig abgelegt haben und wohin sie sonst oft gelegt wurde (bei Reihenfolge: auf welchen Platz).
- **Pro Person / Pro Gruppe**: richtige und abgelegte Karten, wie oft geprüft wurde, letzte Änderung. Ein Klick auf eine Zeile zeigt jede Karte grün/rot. Darunter steht, wer noch nicht geantwortet hat. Einzelne Antworten lassen sich löschen.

Ausgewertet wird immer gegen den gespeicherten Seiteninhalt.

## Hinweise

- Die Lösungen stehen im Seiteninhalt. Für Prüfungen mit hohem Einsatz ist der Block nicht gedacht.
- Word-, HTML- und Markdown-Export sowie die Suche enthalten Begriffe und Karten (gemischt) ohne Lösungen.
- Technisch nutzt der Block dieselbe Tabelle und Schnittstelle wie Lückentext und Auswahlfragen (`lt4_cloze_answers`, `/api/cloze/*`), keine neue Migration. Gespeichert wird pro Karte `KartenId=ZielId` bzw. bei Reihenfolge `KartenId=Position`. Knotentyp `matching`, Block-ID im Attribut `matchingId`; Bewertung mit `scoreMatching(matchingTask(attrs), answers)` aus `@docmost/editor-ext`.
