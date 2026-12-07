# Präsentationsmodus (live)

Jede Seite lässt sich als Folien zeigen, zum Beispiel am Beamer im Unterricht.
LT4-Docs erweitert den Präsentationsmodus von Docmost um drei Dinge:

1. **Alles läuft live mit.** Die Folien hängen direkt am Seitendokument.
   Umfragen, Timer, Whiteboards und andere Blöcke funktionieren in der
   Präsentation genauso wie auf der Seite, und Änderungen an der Seite
   erscheinen sofort auf den Folien.
2. **Live präsentieren, alle folgen.** Die Lehrkraft blättert, und alle, die
   die Seite offen haben, können mit einem Klick mitgehen.
3. **Folientrennung wählbar** und **Laserpointer für alle**.

## Starten

Seitenmenü (`…` oben rechts) › **Präsentationsmodus**.

Die erste Folie zeigt den Seitentitel. Danach beginnt eine neue Folie

- bei jeder **Überschrift 1** (Standard),
- bei jeder **Trennlinie** (`/trennlinie` bzw. `---`),
- und automatisch, wenn der Inhalt nicht mehr auf eine Folie passt.

Über das Symbol **Neue Folie beginnen** in der Leiste unten lässt sich das ändern:
*Bei Überschrift 1*, *Bei Überschrift 1 und 2* oder *Nur bei Trennlinien*.
Die Wahl merkt sich der Browser.

### Tasten

| Taste | Wirkung |
| --- | --- |
| → , Enter | nächste Folie |
| ← | vorige Folie |
| ↓ / ↑, Leertaste, Bild ↓ / Bild ↑ | in langen Folien scrollen, am Ende weiterblättern |
| Pos1 / Ende | erste / letzte Folie |
| Esc | Präsentation beenden |

Unten in der Leiste gibt es außerdem den **Laserpointer** und **Vollbild**.

## Live präsentieren (Lehrkraft)

Wer die Seite bearbeiten darf, sieht in der Leiste **Live präsentieren**.
Nach dem Klick steht oben links „Live · N folgen“, und alle anderen, die diese
Seite gerade geöffnet haben, bekommen unten den Hinweis
„… präsentiert diese Seite gerade live“ mit dem Knopf **Folgen**.

- Wer folgt, sieht immer die Folie der Lehrkraft, auch auf einem anderen
  Bildschirmformat (es wird der erste Block der Folie übertragen, nicht die
  Foliennummer). Die Folientrennung der Lehrkraft gilt dann auch für alle Folgenden.
- Ist der **Laserpointer** der Lehrkraft an, sehen Folgende ihn als roten Punkt.
- Wer selbst blättert, hört auf zu folgen. Über **Folgen** in der Leiste geht
  es wieder zur aktuellen Folie der Lehrkraft.
- Ein zweiter Klick auf **Live** (oder Schließen der Präsentation) beendet die
  Live-Präsentation. Folgende sehen „Die Live-Präsentation wurde beendet.“ und
  können selbst weiterblättern.
- Es präsentiert immer nur eine Person pro Seite live.

Umfragen, Auswahlfragen usw. lassen sich in der Präsentation direkt beantworten;
Ergebnisse erscheinen bei allen live. Den **Timer** startet die Lehrkraft direkt
auf der Folie, alle sehen denselben Countdown.

## Technik

- Die Folien sind ein eigener, nicht bearbeitbarer Editor, der am selben
  Yjs-Dokument hängt wie die Seite. Blöcke außerhalb der aktuellen Folie werden
  nur ausgeblendet (`apps/client/src/lt4/presentation/live-presentation.ts`).
- Die aktuelle Folie wird über die Yjs-Awareness verteilt (Felder `lt4Present`,
  `lt4Follow`, `lt4Laser`). Es wird nichts gespeichert, keine Migration, keine
  neue Server-Schnittstelle.
- Ohne Verbindung zum Server (oder bevor die Seite synchronisiert ist) zeigt der
  Präsentationsmodus eine Momentaufnahme der Seite; Live-Präsentieren ist dann
  nicht möglich.
- Der Präsentationsmodus selbst stammt aus dem freien Docmost-Kern
  (`apps/client/src/features/editor/components/presentation`) und wurde dort
  um die LT4-Funktionen ergänzt.
