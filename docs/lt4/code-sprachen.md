# Weitere Sprachen im Code-Block (ab v1.30.0)

Der Block **Code ausführen** kann neben Python und JavaScript auch:

| Sprache | Einfügen | Läuft mit | Erster Start |
|---|---|---|---|
| HTML / CSS / JavaScript | `/html` | abgeschottetem Vorschau-Rahmen | sofort |
| Blöcke (wie Scratch) | `/scratch` oder `/blöcke` | Blockly, wird zu JavaScript | ca. 1 MB |
| C | `/clang` oder „C ausführen“ | Clang 22 als WebAssembly | einmalig ca. 27 MB |
| C++ | `/cpp` | Clang 22 als WebAssembly | einmalig ca. 27 MB (gleiche Datei wie C) |
| Rust (experimentell) | `/rust` | Rust-Interpreter Miri als WebAssembly | einmalig ca. 55 MB |

Wie bei Python läuft **alles im Browser** der Person, die ausführt – der Server führt nie Code aus.
Die Sprache lässt sich oben rechts im Block oder in den Einstellungen umschalten. Zwischen Text-Code
und Blöcken lässt sich nicht umwandeln; beim Wechsel bekommt der Block das Beispiel der neuen
Sprache (vorher kommt eine Rückfrage).

## HTML / CSS / JavaScript

- Unter dem Code erscheint gleich die **Vorschau** der Seite. Beim Tippen frischt sie sich nach
  kurzer Pause selbst auf; **Ausführen** lädt sie neu. Die Höhe lässt sich unten rechts ziehen.
- `console.log`, Fehler und `alert()` landen in der **Konsole** unter der Vorschau.
- Die Seite läuft in einem abgeschotteten Rahmen (`sandbox="allow-scripts"`): Sie kann nicht auf
  LT4-Docs, Anmeldedaten oder Cookies zugreifen. Links öffnen sich nicht (Hinweis in der Konsole).
- **Tests**: Der Prüfcode ist JavaScript und läuft in der fertig geladenen Seite, z. B.
  ```js
  assert(document.querySelector("h1"), "Es fehlt eine Überschrift");
  document.getElementById("knopf").click();
  assertEqual(document.getElementById("anzeige").textContent, "1");
  ```
  Eine erwartete Ausgabe vergleicht die Konsolenausgabe.
- In der LT4-Docs-App zeigt die Vorschau HTML und CSS; Skripte darin sperrt die App aus
  Sicherheitsgründen.

## Blöcke (wie Scratch)

- Blöcke aus den Kategorien links in den Arbeitsbereich ziehen: **Ereignisse** („Wenn ▶
  angeklickt“, warten), **Bewegung**, **Stift**, **Sagen & Fragen**, **Steuerung**, **Operatoren**,
  **Variablen**, **Listen** und **Eigene Blöcke** (Funktionen). Löschen: Block zurück in die Liste
  ziehen oder Entf.
- Nach **Ausführen** erscheint die **Bühne** (480 × 360, Mitte = x 0 / y 0): Die Figur bewegt sich,
  dreht sich, zeichnet mit dem Stift und zeigt Sprechblasen. ▶ oben rechts spielt es nochmal ab.
  „sage“ schreibt zusätzlich in die Ausgabe, „frage … und warte“ fragt wie `input()` nach.
- **Tests**: erwartete Ausgabe (alles, was „sage“ ausgibt) und/oder Prüfcode in JavaScript.
  Variablen heißen wie in den Blöcken; die Figur fragt man mit `lt4Stage.x()`, `lt4Stage.y()` und
  `lt4Stage.direction()` ab, z. B. `assertEqual(lt4Stage.direction(), 90)`.
- Gespeichert wird das Blockprogramm als Text (JSON) im Block; Suche und Word-Export zeigen die
  Beschriftungen der Blöcke.

## C und C++

- Beim ersten Start lädt der Browser einmalig den Compiler (ca. 27 MB, mit Fortschritt in Prozent).
  Danach übersetzt er in wenigen Sekunden; der Browser merkt sich die Dateien.
- Standard: C17 bzw. C++20, Standardbibliothek mit `printf`/`scanf`, `iostream`, `string`,
  `vector`, `map` usw. **Ausnahmen (`try`/`throw`) gibt es nicht**, ebenso keine Threads und keine
  Dateien vom eigenen Rechner.
- Eingaben (`scanf`, `std::cin`) fragen wie bei Python in der Ausgabe nach. Bei **Tests** bekommt das
  Programm nach der letzten Eingabe „Dateiende“ – Schleifen wie `while (scanf(...) == 1)` enden also.
- **Übersetzungsfehler** erscheinen mit Zeile, die Zeile wird im Code markiert. Laufzeitfehler
  (z. B. Speicherzugriffsfehler) bekommen einen kurzen Hinweis. Ein Rückgabewert ungleich 0 aus
  `main` zählt als Fehler.

## Rust (experimentell)

- Rust wird nicht übersetzt, sondern vom Interpreter **Miri** ausgeführt (Rust nightly vom Juni
  2024, Edition 2021). Das ist langsamer als echtes Rust, reicht aber für Übungsprogramme. Beim
  ersten Start lädt der Browser einmalig ca. 55 MB.
- Standardbibliothek ja, **keine externen Crates**. Eingaben per `std::io::stdin().read_line(...)`.
- Fehler des Compilers (z. B. `E0308 mismatched types`) und Paniken (z. B. Index außerhalb des
  Vektors) erscheinen mit Zeile.
- Bei langen Schleifen das Zeitlimit im Block hochsetzen.

## Programmieraufgaben

Tests, versteckte Tests, Musterlösung, Abgabe und Noten funktionieren in allen Sprachen wie in
[Programmieraufgaben](programmieraufgaben.md) beschrieben. Prüfcode gibt es für Python,
JavaScript, HTML und Blöcke; bei C, C++ und Rust prüfen Tests die Ausgabe.

## Für Betreiber

- Compiler und Rust liegen auf dem **eigenen Server** unter `/lt4/clang/…` und `/lt4/rust/…`
  (fest versioniert, gepackt ausgeliefert, lange zwischengespeichert). Es gehen keine Daten an fremde
  Server.
- Das Docker-Image wird dadurch ca. 330 MB größer. Rust lädt der Build einmal von GitHub (Projekt
  *rubri*, fester Stand, mit Prüfsumme). Klappt das nicht, baut das Image trotzdem und Rust meldet
  „auf diesem Server nicht installiert“. Mit `LT4_RUST=off` beim Bauen bleibt Rust ganz weg.
- Die **LT4-Docs-App** liefert die Compiler nicht mit (der Installer bliebe sonst riesig): Sie lädt
  sie beim ersten Gebrauch von jsDelivr (C/C++) bzw. GitHub (Rust) und braucht dafür Internet.

## Lizenzen

Blockly (Apache-2.0), YoWASP Clang/LLVM (ISC bzw. Apache-2.0 mit LLVM-Ausnahme), Miri und
Rust-Standardbibliothek (MIT/Apache-2.0, Build aus *rubri*, MIT), browser_wasi_shim (MIT/Apache-2.0).
