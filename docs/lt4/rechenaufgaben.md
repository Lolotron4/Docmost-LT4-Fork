# Rechenaufgaben (fest oder mit Zufallszahlen)

Der Block **Rechenaufgaben** enthält feste Aufgaben (für alle gleich) und/oder
Aufgaben mit Zufallszahlen. Jede Person
bekommt **eigene Zahlen**, die aber dauerhaft gleich bleiben (auch nach dem
Neuladen und auf einem anderen Gerät). Abschreiben beim Nachbarn hilft also
nicht. Die Ergebnisse werden automatisch geprüft und zählen in der
[Notenübersicht](notenuebersicht.md).

## Einfügen

Im Editor `/rechen` tippen (auch über *Einfügen > Rechenaufgaben*):

- **Rechenaufgaben** – Startblock mit einer Plus-Aufgabe, die Einstellungen öffnen sich sofort.
- **Feste Rechenaufgaben** – vier vorgegebene Aufgaben ohne Zufall, für alle gleich.
- **Kopfrechnen: Plus und Minus** – zweistellige Aufgaben, keine negativen Ergebnisse.
- **Einmaleins** – zehn Malaufgaben, Lesende dürfen sich neue Zahlen holen.
- **Teilen ohne Rest** – Divisionsaufgaben, die immer aufgehen.
- **Prozentrechnung** – Prozentwerte, gerundet auf Cent.
- **Satz des Pythagoras** – Hypotenuse aus zufälligen Seitenlängen.

## Aufgaben anlegen

Über den **Stift** (im Bearbeitungsmodus) öffnen sich drei Reiter:

### Aufgaben

- **Feste Aufgabe**: einfach eintippen, z. B. Aufgabentext `24 · 15 =` und
  Lösung `360` (oder `24 · 15`, dann rechnet der Block selbst).
- **Mehrere feste Aufgaben einfügen**: eine Aufgabe pro Zeile:
  - `24 · 15` – Lösung wird ausgerechnet,
  - `12 · 7 = 84` – Lösung steht hinter dem Gleichheitszeichen,
  - `Wie viele Beine haben 3 Hunde? | 12` – Textaufgabe, Lösung nach dem Strich
    (Einheit dahinter erlaubt: `… | 3,25 kg`).
- Feste und zufällige Aufgaben lassen sich in einem Block mischen.
- **Aufgabentext** mit Platzhaltern in geschweiften Klammern: `{a} · {b} =`.
  Auch Rechnungen gehen: `Ein Rechteck ist {a} cm lang und {b} cm breit.`
  oder `{a · b}`.
- **Lösung (Formel)** mit denselben Buchstaben: `a · b`, `a / b`,
  `sqrt(a^2 + b^2)`, `p / 100 · G`. Erlaubt ist alles, was auch der
  [Funktionen-Block](funktionen.md) versteht (`²`, `√`, `sin`, `round`, `floor`,
  Komma als Dezimalzeichen …).
- **Einheit** (cm, €, %) steht hinter dem Eingabefeld; Lernende dürfen sie
  mittippen.
- **Runden auf** ganze Zahlen oder 1–3 Nachkommastellen. Genauere Eingaben
  zählen auch (5,83 statt 5,8).
- **Erlaubte Abweichung**, z. B. 0,1 für Schätzaufgaben.

### Zufallszahlen

Jeder Buchstabe (`a`, `b`, `n`, `a_1` …) bekommt pro Person eine Zahl:

| Art | Beispiel |
| --- | --- |
| Zahlenbereich | von 10 bis 99, Schrittweite 1 (oder 0,5 / 10 …), außer `0` |
| Liste von Werten | `5; 10; 15; 20; 25` |
| Fester Wert | `12` – für alle gleich |
| Formel | `b · c` aus weiter oben stehenden Buchstaben |

**Bedingungen** stehen eine pro Zeile, z. B. `a > b` (keine negativen
Ergebnisse), `a ≠ b` oder `a + b <= 100`. Es wird so lange neu gezogen, bis
alle Bedingungen stimmen. Lassen sie sich nicht erfüllen, warnt der Dialog.

Tipp für Aufgaben, die aufgehen: erst die Lösung ziehen, dann rückwärts
rechnen (`b` und `c` zufällig, `a = b · c`, Aufgabe `{a} : {b}`).

### Einstellungen

- **Titel**, **Arbeitsauftrag** und **Durchgänge**: Bei 10 Durchgängen
  erscheinen alle Aufgaben zehnmal mit jeweils neuen Zahlen.
- **Speicherart** wie bei den anderen Lernblöcken:
  - *Pro Person*: eigene Zahlen und Antworten (Standard).
  - *Pro Gruppe*: jede Gruppe hat eigene Zahlen und eine gemeinsame Antwort.
  - *Für alle: Bearbeitung*: alle haben dieselben Zahlen und füllen gemeinsam aus.
  - *Nicht speichern*: eigene Zahlen, nach dem Neuladen leer.
  - *Nicht speichern – nur Lösungen*: alle sehen dieselben Aufgaben mit Lösung.
- **Hilfen für Lesende**: *Prüfen*, *Lösung zeigen* und *Neue Zahlen holen*.
  „Neue Zahlen“ löscht die Antworten und ist zum Üben gedacht, nicht für Tests.

Unten im Dialog zeigt eine **Vorschau** die Aufgaben mit Lösung; der Würfel
zieht andere Beispielzahlen.

## Im Unterricht

- Lernende tippen ihre Ergebnisse ein (Enter = prüfen). Nach *Prüfen* werden
  richtige Zeilen grün, falsche rot markiert, dazu „x von y richtig“.
- Lesende sehen die Lösungen nie von selbst, nur über *Lösung zeigen*, wenn
  das erlaubt ist.
- Im Bearbeitungsmodus sieht die Lehrkraft ihre eigenen Zahlen. Die Lösungen
  sind ausgeblendet (z. B. zum Zeigen am Beamer) und lassen sich über das
  **Auge** in der Kopfzeile einblenden. Der Würfel zeigt andere Beispielzahlen.
- Über das **Diagramm-Symbol** sehen Schreibberechtigte alle Ergebnisse: pro
  Person (bzw. Gruppe) die Eingaben mit richtig/falsch. Beim Überfahren
  erscheinen die Aufgabe mit den Zahlen dieser Person und die Lösung.
  Antworten lassen sich dort zurücksetzen.
- In der **Notenübersicht** zählt jede Aufgabe (je Durchgang) einen Punkt.

Hinweis: Die Formeln stecken wie bei Lückentext und Auswahlfragen im
Seiteninhalt. Für echte Prüfungen deshalb nicht auf Geheimhaltung verlassen.

## Technik

- Knoten `mathtask` in `packages/editor-ext/src/lib/mathtask`. Die
  Zufallszahlen entstehen aus einem Startwert aus Block-ID, Speicherschlüssel
  (`u:<Person>`, `g:<Gruppe>`, `all`), Variante und Durchgang (FNV-1a +
  mulberry32). Darum kann der Server sie zum Bewerten nachrechnen, ohne sie zu
  speichern. Formeln laufen über den Parser des Funktionen-Blocks (kein `eval`).
- Antworten über `/api/cloze/*` (Tabelle `lt4_cloze_answers`) als
  `FrageId#Durchgang=Wert`, neue Zahlen als `_v=<Variante>`. Keine Migration.
- Bewertung `scoreMathTask(attrs, antworten, scopeKey)`, Notenquelle in
  `apps/server/src/lt4/grades/cloze-grade-source.ts`.
- Darstellung in `apps/client/src/lt4/mathtask` (Block und Dialog auch von der
  LT4-Docs-App genutzt). In der App (ab 0.13.0) hängen die Zahlen an einer
  Gerätekennung, die Antworten bleiben auf dem Gerät.
- Word-/HTML-Export und Suche: Zeile mit Beispielzahlen, z. B.
  „🧮 Einmaleins: 7 · 4 = ____ (10 Durchgänge)“.
- Tests: `apps/server/src/lt4/mathtask/mathtask.spec.ts`.
