# Funktionen-Block (Funktionsplotter für Mathe)

Der Funktionen-Block zeichnet Funktionen in ein Koordinatensystem – ähnlich wie
ein Grafikrechner, direkt auf der Seite. Dazu gibt es Schieberegler für
Parameter, besondere Punkte, eine Wertetabelle und einen Aufgabenmodus, in dem
Lernende den Funktionsterm zu einem Graphen finden.

## Einfügen

Im Editor `/funktion` tippen (auch über *Einfügen > Funktionen zeichnen*):

- **Funktionen zeichnen** – leerer Block, die Einstellungen öffnen sich sofort.
- **Lineare Funktion mit Schiebereglern** – `f(x) = mx + b` mit Reglern für m und b.
- **Parabel (Scheitelpunktform)** – `f(x) = a(x − d)² + c` mit Reglern.
- **Funktionsterm bestimmen** – fertige Aufgabe (siehe unten).

## Terme eingeben

Im Bearbeitungsmodus stehen die Terme direkt im Block (Enter übernimmt), mehr
über den Stift. Schreibweisen:

| Eingabe | Bedeutung |
|---|---|
| `2x + 1`, `f(x) = 2x + 1`, `y = 2x + 1` | lineare Funktion (Name f, g, h … wird sonst automatisch vergeben) |
| `x^2`, `x²`, `3(x-1)^2`, `0,5x` | Potenzen, Klammern, Komma als Dezimalzeichen, `2x` = 2·x |
| `sin(x)`, `cos`, `tan`, `sqrt(x)` / `√(x)`, `|x|`, `e^x`, `ln(x)`, `log(x)`, `log(2; x)` | Standardfunktionen |
| `a x^2 + b` | jeder weitere Buchstabe wird zum **Schieberegler** |
| `g(x) = f(x) + 2`, `f'(x)`, `f''(x)` | Verweise auf andere Funktionen und Ableitungen |
| `pi` / `π`, `e` | Konstanten |

Mehrere Argumente mit Semikolon: `max(x; 2)`. Pro Funktion lassen sich Farbe,
gestrichelte Linie, Ein-/Ausblenden und ein Definitionsbereich („nur von … bis“)
einstellen. Unter *Vorlage* gibt es typische Schulfunktionen.

## Bedienen

- **Verschieben** per Ziehen, **zoomen** mit zwei Fingern, Strg/⌘ + Mausrad
  oder den Lupen. Beim Überfahren zeigt eine Markierung `f(x) = …` an.
- **Schieberegler** mit Wiedergabe-Knopf (Animation zwischen Minimum und Maximum).
- **Besondere Punkte** (Nullstellen, Hoch-/Tiefpunkte, Wendepunkte,
  Schnittpunkte, y-Achsenabschnitt) werden markiert und unter dem Graphen
  aufgelistet; einzeln ein-/ausschaltbar unter *Ansicht*.
- **Eigene Punkte** unter *Regler und Punkte*; Koordinaten dürfen Terme sein
  (z. B. `x = 1`, `y = g(1)`), dann wandert der Punkt mit dem Graphen.
- **Wertetabelle** über das Tabellen-Symbol (Bereich und Schrittweite unter *Ansicht*).
- **Vollbild** für Beamer/Tafel.

Wer die Seite bearbeiten darf, verstellt Regler für alle (auch im Lesemodus)
und kann einen verschobenen Ausschnitt mit dem Disketten-Symbol für alle
speichern. Lesende dürfen Regler und Ausschnitt nur für sich verändern (unter
*Ansicht* abschaltbar); das Fadenkreuz-Symbol stellt den gespeicherten Stand
wieder her.

## Aufgabenmodus: Funktionsterm bestimmen

Im Reiter *Funktionen* eine Funktion mit der **Zielscheibe** als *gesucht*
markieren. Lesende sehen dann nur den Graphen und tippen den Term ein. Optional
erscheint ihr Term sofort gestrichelt im Koordinatensystem.

- **Gleichwertige Terme zählen**: `2(x + 1)` ist genauso richtig wie `2x + 2`
  (Vergleich der Funktionswerte an vielen Stellen im sichtbaren Bereich).
  Unter *Aufgabe* lässt sich eine erlaubte Abweichung einstellen (z. B. 0,1,
  wenn nur ungefähr abgelesen werden soll).
- Speicherarten wie bei den anderen Lernblöcken: pro Person, für alle
  (gemeinsam bearbeiten), pro Gruppe, nicht speichern, nicht speichern – nur
  Lösungen.
- Arbeitsauftrag, *Prüfen* und *Lösung zeigen* für Lesende einstellbar.
- Wer bearbeiten darf, sieht über das Diagramm-Symbol die **Ergebnisse** (Term,
  richtig/falsch, Prüfungen) und kann Antworten zurücksetzen.
- Gesuchte Funktionen zählen in der **Notenübersicht** (1 Punkt je Term).
- In Export und Suche stehen gesuchte Terme als `f(x) = ?`.

Hinweis: Die Lösung steckt wie bei Lückentext und Auswahlfragen im
Seiteninhalt. Für echte Prüfungen deshalb nicht auf Geheimhaltung verlassen.

## Technik

- Knoten `plot` in `packages/editor-ext/src/lib/plot` (eigener Formel-Parser
  ohne `eval`, numerische Suche nach besonderen Punkten, Bewertung
  `scorePlotTask`). Darstellung in `apps/client/src/lt4/plot` (Block, SVG-
  Zeichenfläche und Dialog auch von der LT4-Docs-App genutzt).
- Funktionen, Regler, Punkte, Ansicht und Einstellungen stehen in den
  Attributen des Blocks und werden über die gemeinsame Bearbeitung verteilt.
  Keine neue Tabelle, keine Migration.
- Antworten im Aufgabenmodus über `/api/cloze/*` (Tabelle `lt4_cloze_answers`,
  Antworten als `FunktionsId=Term`), Notenquelle in
  `apps/server/src/lt4/grades/cloze-grade-source.ts`.
- Word-/HTML-/Markdown-Export und Suche: Zeile wie
  „📈 Funktionen: f(x) = 0,5x + 1; g(x) = a(x − 1)² − 3 (a = 1)“.
- LT4-Docs-App (ab 0.12.0): gleicher Block, Antworten bleiben auf dem Gerät.
- Tests: `apps/server/src/lt4/plot/plot.spec.ts`.
