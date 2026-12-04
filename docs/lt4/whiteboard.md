# Gemeinsames Whiteboard

Eine Zeichenfläche im Dokument, auf der mehrere Personen **gleichzeitig** skizzieren, z. B. für Gruppenarbeit, Mindmaps, Ablaufpläne oder ein Brainstorming im Serverteam. Die Zeichenwerkzeuge kommen von [Excalidraw](https://excalidraw.com) (Rechteck, Raute, Kreis, Pfeil, Linie, Stift, Text, Bild, Radierer).

## Was der Docmost-Kern schon hatte

Der freie Kern kann Excalidraw- und Draw.io-Zeichnungen einbetten. Die werden aber nur von einer Person in einem Dialog bearbeitet und beim Schließen als Bild gespeichert; wer gleichzeitig zeichnet, überschreibt sich gegenseitig. Der Excalidraw-Block des Kerns bleibt unverändert erhalten. Das Whiteboard ist ein eigener Block, der dieselbe Zeichenbibliothek nutzt und das Live-Zeichnen ergänzt.

## Einfügen

Im Editor `/` tippen und **Gemeinsames Whiteboard** wählen (Suchbegriffe: whiteboard, zeichnen, tafel, skizze, gruppenarbeit). Alternativ in der festen Symbolleiste unter **Mehr einfügen**. Die große Zeichenfläche öffnet sich sofort.

Im Dokument zeigt der Block eine Vorschau der Zeichnung, die sich live mitbewegt, und oben rechts die Personen, die gerade im Board sind. Über **Mitzeichnen** (oder Doppelklick auf die Vorschau) öffnet sich die große Zeichenfläche. Über das Menü `…` lassen sich die Höhe der Vorschau (klein/mittel/groß) einstellen und der Block löschen. Den Titel ändert man oben links in der großen Ansicht.

## Gemeinsam zeichnen

- Alle, die die Seite offen haben, sehen jede Änderung sofort, auch in der Vorschau.
- In der großen Ansicht sieht man die Mauszeiger der anderen mit Namen und in ihrer Farbe, ebenso was sie gerade ausgewählt haben.
- Rückgängig/Wiederholen betrifft nur die eigenen Schritte.
- Wer nur Leserecht hat (oder die Seite im Modus **Lesen** offen hat), sieht das Board live, kann aber nichts ändern (Knopf **Ansehen**).
- Bilder, die man ins Board zieht, werden als Anhang der Seite hochgeladen und erscheinen dann bei allen.

Es gelten die normalen Seitenrechte: wer die Seite bearbeiten darf, darf auch im Board zeichnen. Eine eigene Einstellung gibt es nicht.

## Wo die Zeichnung gespeichert wird

- **Live-Inhalt:** im gemeinsamen Dokument der Seite (dasselbe, über das auch der Text live abgeglichen wird). Deshalb braucht es keine neue Tabelle und keine Migration.
- **Bild:** Wer etwas geändert hat, speichert nach etwa 8 Sekunden Pause (und beim Schließen) zusätzlich ein SVG-Bild mit eingebetteter Zeichnung als Anhang `whiteboard.excalidraw.svg`. Dieses Bild erscheint in Exporten (Word, HTML, Markdown, .lt4docs), in öffentlichen Freigaben, im Seitenverlauf und in der Client-App.
- **Kopien:** Wird eine Seite dupliziert, kopiert oder ein Board per Kopieren/Einfügen verdoppelt, startet die Kopie mit dem zuletzt gespeicherten Bild und ist danach ein eigenes Board.

## Client-App

Der Block funktioniert auch in der LT4-Docs Client-App (ab Version 0.11.0), dort ohne Live-Zeichnen: man zeichnet allein, **Speichern & schließen** legt das Bild im Tresor ab. Über .lt4docs lässt sich ein Board zwischen App und Server austauschen; auf dem Server wird es beim ersten Öffnen aus dem Bild wieder zu einem Live-Board.

## Hinweise

- Schriften der Zeichenbibliothek lädt der Browser wie beim Excalidraw-Block des Kerns von esm.sh. Ohne Internet erscheinen Texte in einer Ersatzschrift.
- Im Vorlagen-Editor gibt es kein Live-Dokument; dort wird das Board wie die Kern-Zeichnung im Dialog bearbeitet und beim Schließen gespeichert.
