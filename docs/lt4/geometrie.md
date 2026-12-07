# Geometrie-Block (Konstruieren wie mit Zirkel und Lineal)

Der Geometrie-Block ist eine Zeichenfläche für dynamische Geometrie – ähnlich
wie GeoGebra Geometrie, direkt auf der Seite. Punkte, Strecken, Kreise,
Vielecke und Winkel werden mit einer Werkzeugleiste konstruiert. Zieht man
einen freien Punkt, rechnet der Block alles neu, was darauf aufbaut (Schnitt-
punkte, Senkrechte, Spiegelbilder, Längen und Winkel).

Er ergänzt den [Funktionen-Block](funktionen.md): dort Graphen und Terme,
hier Konstruktionen.

## Einfügen

Im Editor `/geometrie` tippen (auch über *Einfügen > Geometrie*):

- **Geometrie** – leere Zeichenfläche, das Punkt-Werkzeug ist gleich aktiv.
- **Dreieck mit Seiten und Winkeln** – Ecken ziehen, Seitenlängen (cm) und Winkel passen sich an.
- **Satz des Thales** – Punkt C auf dem Halbkreis ziehen, der Winkel bleibt 90°.
- **Achsenspiegelung** – Dreieck und Spiegelbild an einer Geraden.

## Werkzeuge

Im Bearbeitungsmodus steht über der Zeichenfläche die Werkzeugleiste. Gruppen
mit kleinem Pfeil öffnen ein Menü. Unter der Leiste steht immer, was als
Nächstes anzuklicken ist.

| Gruppe | Werkzeuge |
|---|---|
| Bewegen | Punkte ziehen, Objekte auswählen; ganze Strecken/Vielecke/Kreise verschieben, wenn ihre Punkte frei sind |
| Punkt | Punkt (frei, auf einer Linie/einem Kreis oder an einer Kreuzung als Schnittpunkt), Schnittpunkt, Mittelpunkt |
| Linien | Strecke, Strecke mit fester Länge, Gerade, Halbgerade |
| Konstruktion | Senkrechte, Parallele, Mittelsenkrechte, Winkelhalbierende |
| Vieleck | Vieleck (Ecken anklicken, mit der ersten Ecke schließen), regelmäßiges Vieleck (Eckenzahl wählbar) |
| Kreis | Kreis durch Punkt, Kreis mit Radius |
| Winkel | Winkel (Punkt – Scheitel – Punkt), Maß anzeigen |
| Abbildungen | Achsenspiegelung, Punktspiegelung, Drehung um einen Punkt (Winkel wählbar), Verschiebung um einen Pfeil |
| Löschen | löscht ein Objekt samt allem, was darauf aufbaut |

Dazu: Farbe für neue Objekte, Rückgängig/Wiederholen (auch Strg + Z / Strg + Umschalt + Z),
Esc bricht die laufende Konstruktion ab, Entf löscht das ausgewählte Objekt.

Neue Punkte rasten am Gitter ein (abschaltbar). Klickt man mit einem Werkzeug
ins Leere, entsteht der nötige Punkt automatisch.

## Objektliste

Unter der Zeichenfläche stehen alle Objekte mit Namen, Definition und Maß
(Länge, Radius, Fläche, Winkelgröße, Koordinaten). Im Bearbeitungsmodus lassen
sich dort Namen ändern, Koordinaten freier Punkte und Radius/Drehwinkel/
Eckenzahl genau eintippen, und über „…“: Farbe, ein-/ausblenden, Namen und Maß
anzeigen, gestrichelt, überstumpfe Winkel, Punkt festhalten, löschen.

## Einstellungen (Zahnrad)

- Titel, Höhe, Gitter, Koordinatenachsen, Einrasten, Nachkommastellen, Einheit (z. B. cm).
- Aktuellen Ausschnitt als Startansicht übernehmen (oder in der Kopfzeile „Ansicht für alle speichern“).
- **Lesende dürfen …**
  - die Zeichenfläche verschieben und zoomen,
  - Punkte ziehen (nur bei sich, „Zurücksetzen“ stellt den gespeicherten Stand wieder her),
  - **selbst konstruieren**: Sie bekommen die Werkzeugleiste und bauen auf der
    Konstruktion auf. Ihre Ergänzungen werden nur in ihrem Browser bzw. auf
    ihrem Gerät gespeichert und sind als „Meins“ markiert.
  - **Konstruktion Schritt für Schritt abspielen**: ein Regler mit
    Abspielknopf zeigt die Objekte in der Reihenfolge, in der sie entstanden sind.
- Objektliste für Lesende anzeigen.

## Speicherung

Alles steht in den Attributen des Blocks (gemeinsame Bearbeitung über Yjs),
keine Tabelle, keine Migration. Jedes Objekt verweist nur auf frühere Objekte,
darum gibt es keine Kreisbezüge. Im Word-Export und in der Suche erscheint der
Block als Textzeile mit Objekten und Maßen.

## LT4-Docs Client

Die App (ab 0.13.0) zeigt und bearbeitet denselben Block. Eigene Ergänzungen
von Lesenden bleiben auf dem Gerät.

## Technik

- Knoten `geometry` in `packages/editor-ext/src/lib/geometry` (Rechenkern
  `geometry-utils.ts`: Formen, Schnittpunkte, Abbildungen, Maße, Vorlagen).
- Ansicht `apps/client/src/lt4/geometry` (Block, Zeichenfläche, Werkzeuge,
  Einstellungen; nur relative Importe, weil die Client-App sie mitbenutzt).
- Tests: `apps/server/src/lt4/geometry/geometry.spec.ts`.
