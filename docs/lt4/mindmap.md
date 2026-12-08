# Mindmap

Ein Block zum **gemeinsamen Ideensammeln**: Alle, die die Seite bearbeiten dürfen, legen gleichzeitig Punkte an, benennen sie um und ordnen sie per Ziehen neu. Alle anderen sehen jede Änderung sofort. Gedacht für Brainstorming in der Gruppenarbeit, Stoffsammlungen, Themenübersichten oder Planungen im Serverteam.

Der Block ist eine eigene LT4-Entwicklung (kein Docmost-Code) und läuft auch in der Client-App.

## Einfügen

Im Editor `/` tippen und **Mindmap** wählen (Suchbegriffe: mindmap, ideen, brainstorming, gedankenkarte, cluster, struktur). Alternativ in der festen Symbolleiste unter **Mehr einfügen › Mindmap**. Man kann sofort das zentrale Thema eintippen.


## Bedienung

Erst einen Punkt anklicken, dann:

| Taste | Wirkung |
| --- | --- |
| **Tab** | Unterpunkt anlegen |
| **Enter** | Nachbarpunkt anlegen (beim zentralen Thema: Unterpunkt) |
| Lostippen, **F2** oder Doppelklick | Text ändern (Umschalt+Enter = neue Zeile, Enter = fertig, Esc = abbrechen) |
| **Entf** / **Rücktaste** | Punkt samt Unterpunkten löschen |
| **Leertaste** | Unterpunkte ein- und ausklappen |
| **Pfeiltasten** | zum nächsten Punkt in die Richtung springen |
| **Alt + ↑/↓** | unter den Geschwistern nach oben/unten schieben (Organigramm: Alt + ←/→) |
| **Strg + Z** / **Strg + Y** | eigene Schritte rückgängig machen / wiederholen |
| **Strg + V** | eingefügter Text mit mehreren Zeilen wird zur Gliederung unter dem ausgewählten Punkt |

Dieselben Befehle gibt es als Knöpfe in der Leiste über der Fläche, damit es auch auf Tablets und Handys klappt.

- **Ziehen** eines Punktes auf einen anderen hängt ihn dort als Unterpunkt an. Am oberen oder unteren Rand eines Punktes abgelegt, landet er davor oder dahinter. Ein blauer Rahmen bzw. Strich zeigt, wo er landet.
- **Farbe:** jeder Hauptast bekommt automatisch eine eigene Farbe. Über die Palette lässt sich für einen Punkt (und seine Unterpunkte) eine andere wählen.
- **Fläche verschieben:** auf freier Fläche ziehen. **Zoomen:** Knöpfe `+`/`−`, Strg + Mausrad oder mit zwei Fingern. **Einpassen** zeigt wieder alles. Im **Vollbild** verschiebt das Mausrad die Fläche.


## Gemeinsam arbeiten

- Neue Punkte, Texte (schon beim Tippen), Verschiebungen und Farben erscheinen bei allen sofort.
- Wer gerade welchen Punkt ausgewählt hat, sieht man an einem Rahmen in der Farbe der Person mit ihrem Namen, beim Tippen mit „schreibt …“. Oben neben dem Titel stehen die Personen, die gerade in der Mindmap sind.
- Zwei Personen können gleichzeitig verschiedene Punkte anlegen und ändern, ohne sich zu überschreiben. Ändern beide denselben Punkt, gilt die letzte Änderung.
- Rückgängig betrifft nur die eigenen Schritte.
- Wer nur Leserecht hat (oder die Seite im Modus **Lesen** offen hat), sieht alles live, kann die Fläche verschieben, zoomen, Äste für sich ein-/ausklappen und das Bild herunterladen, aber nichts ändern.


Es gelten die normalen Seitenrechte; eine eigene Einstellung gibt es nicht.

## Einstellungen

Das Zahnrad öffnet die Einstellungen:

- **Titel** (optional, steht über der Mindmap und im Export)
- **Anordnung:** *Mindmap (beidseitig)* mit dem Thema in der Mitte, *Nach rechts* (Baum von links nach rechts) oder *Organigramm (nach unten)*
- **Höhe** der Fläche im Dokument
- **Punkte aus einer Gliederung hinzufügen:** ein Punkt pro Zeile, Unterpunkte einrücken (Leerzeichen oder Tab; Spiegelstriche und Nummern werden entfernt). Praktisch, um eine vorbereitete Stoffsammlung schnell als Mindmap anzulegen.


## Export

Über den Download-Knopf: **Als PNG** oder **Als SVG herunterladen** (immer komplett ausgeklappt) und **Als Gliederung kopieren** (eingerückter Text für Word, E-Mail oder Chat).

In Word-, HTML- und Markdown-Exporten der Seite erscheint die Mindmap als eingerückte Liste. Öffentliche Freigaben und der Seitenverlauf zeigen die Mindmap zum Ansehen (verschieben, zoomen, einklappen, aber nicht ändern).

## Wo die Mindmap gespeichert wird

- **Live-Inhalt:** im gemeinsamen Dokument der Seite, ein Eintrag pro Punkt (wie beim Whiteboard). Keine neue Tabelle, keine Migration.
- **Abbild:** zusätzlich stehen alle Punkte im Block selbst. Es wird kurz nach jeder Änderung nachgeführt und für Export, Freigaben, Verlauf, Kopien und die Client-App genutzt.
- **Kopien:** Wird eine Seite dupliziert oder der Block kopiert, startet die Kopie mit dem letzten Stand und ist danach eine eigene Mindmap.

## Client-App

Ab Client-Version 0.16.0. Dort ohne Live-Abgleich: man bearbeitet allein, die Punkte stehen direkt im Block. Über `.lt4docs` lässt sich eine Mindmap zwischen App und Server austauschen; auf dem Server wird sie beim ersten Öffnen wieder live. Bilder speichert die App über einen Speichern-Dialog.
