# Code ausführen (Python und JavaScript)

> Seit v1.30.0 kann der Block außerdem HTML/CSS, Blöcke (wie Scratch), C, C++ und Rust – siehe
> [Weitere Sprachen im Code-Block](code-sprachen.md).

Der Block **Code ausführen** bringt lauffähigen Code direkt auf die Seite, z. B. für den
Informatikunterricht. Alle können auf **Ausführen** drücken und sehen die Ausgabe sofort darunter.
Der Code läuft **im Browser der Person, die ausführt** – nie auf dem Server. Darum braucht es
keine Einrichtung, und ein fehlerhaftes Programm kann dem Server nicht schaden.

## Einfügen

Im Editor `/python` bzw. `/javascript` tippen (oder „Python ausführen“ im Menü *Mehr einfügen*
der Symbolleiste). Der Block startet mit einem kleinen Beispiel. Die Sprache lässt sich oben rechts
im Block umschalten.

## Bedienen

- **Ausführen** (grün) oder **Strg+Enter** im Code-Feld. Während das Programm läuft, wird daraus
  **Stopp**.
- **Python** wird beim ersten Start einmalig geladen (ca. 13 MB, liegt auf dem eigenen Server).
  Danach startet jedes Programm sofort; der Browser merkt sich die Dateien.
- **Eingaben**: `input()` (Python) bzw. `prompt()` (JavaScript) fragen direkt in der Ausgabe wie in
  einem Terminal nach. Nach Enter läuft das Programm weiter. (Technisch startet es neu und spielt
  die bisherigen Eingaben ab; Zufallszahlen bleiben dabei gleich.)
- **Fehler** erscheinen rot, ohne die internen Zeilen von Python. Die Zeile wird im Code markiert,
  darunter steht ein kurzer Hinweis auf Deutsch (z. B. bei `NameError`, Einrückungsfehlern oder
  Division durch 0).
- **Endlosschleifen** werden nach dem Zeitlimit (Standard 30 Sekunden) abgebrochen, ebenso
  Programme mit riesiger Ausgabe. Die Seite friert dabei nicht ein.
- **Diagramme**: Mit `matplotlib` gezeichnete Diagramme erscheinen als Bild in der Ausgabe
  (`plt.show()` oder automatisch am Ende).
- **Pakete** wie `numpy`, `pandas` oder `matplotlib` werden beim ersten `import` automatisch
  nachgeladen. Diese kommen vom Pyodide-CDN (jsDelivr) und brauchen Internet; der Python-Kern selbst
  nicht. `turtle` und `tkinter` gibt es im Browser nicht.
- Code-Feld: Tab rückt ein (Python 4, JavaScript 2 Leerzeichen), Umschalt+Tab rückt aus, Enter
  übernimmt die Einrückung (nach `:` bzw. `{` eine Stufe mehr). Esc verlässt das Feld.
- **Vollbild** für Beamer und **Code kopieren** oben rechts.

## Lesende (Schülerinnen und Schüler)

Wer die Seite nur lesen darf, kann den Code trotzdem **ändern und ausprobieren**: Es entsteht eine
eigene Kopie, die nur im eigenen Browser gespeichert wird („Deine Version“). Mit dem Pfeil-Symbol
geht es zurück zum Original. Ändert die Lehrkraft den Code und die Kopie war unverändert, sehen alle
automatisch die neue Fassung.

Wer die Seite bearbeiten darf, ändert im Bearbeitungsmodus den Code im Dokument selbst (für alle).

## Einstellungen (Zahnrad)

Reiter **Allgemein**:

- Titel und Sprache
- **Vorgegebene Eingaben** – eine pro Zeile; `input()` nimmt sie der Reihe nach, danach wird gefragt
- **Zeitlimit** – 5 Sekunden bis 5 Minuten
- **Lesende dürfen den Code ändern** (Standard an)
- **Zeilennummern** (Standard an)
- **Code für Lesende ausblenden** – nur Ausführen-Knopf und Ausgabe, z. B. für Vorführungen

Reiter **Aufgabe**:

- **Arbeitsauftrag** – steht über dem Code
- **Erwartete Ausgabe** – nach jedem Lauf zeigt der Block „Richtig! Die Ausgabe stimmt.“ oder
  „Noch nicht: Ab Zeile 3 weicht die Ausgabe ab.“ Auf Wunsch lässt sich die erwartete Ausgabe
  einblenden.
- **Vergleich** – gleiche Zeilen (Standard, ignoriert Leerzeichen am Zeilenende), genau gleich oder
  „Ausgabe enthält den Text“.
- Tipp: Erst die Lösung schreiben und ausführen, dann „Ausgabe des letzten Laufs übernehmen“ und
  den Code durch den Startcode ersetzen.

Die Prüfung läuft im Browser und wird nicht gespeichert – sie ist zum Üben gedacht.

**Neu ab v1.29.0:** Richtige Programmieraufgaben mit mehreren Tests (auch versteckten), Musterlösung,
Abgabe und Punkten in der Notenübersicht – siehe [programmieraufgaben.md](programmieraufgaben.md).

## Client-App

In der LT4-Docs Client-App (ab 0.13.0) gibt es denselben Block unter `/python` bzw. `/javascript`.
Python ist in der App enthalten und läuft **ohne Internet**; nur Zusatzpakete wie numpy brauchen beim
ersten Laden Internet.

## Technik

- Knoten `codeRun` in `packages/editor-ext/src/lib/code-run`. Code, Eingaben, Einstellungen und
  Aufgabe stehen in den Attributen; keine Tabelle, keine Migration. Im HTML steht der Code als
  `<pre><code class="language-python">`, damit Export (Markdown, HTML, Word) und Suche ihn als
  normalen Code sehen.
- Darstellung in `apps/client/src/lt4/code-run` (auch von der Client-App genutzt). Ausgeführt wird
  in einem Web Worker (`code-run.worker.ts`): Python mit [Pyodide](https://pyodide.org) 314,
  JavaScript als Funktion mit eigenem `console`/`prompt`. Ein Worker pro Browser-Tab, ein Lauf zur
  Zeit; Stopp/Zeitlimit beenden den Worker.
- Der Pyodide-Kern kommt aus dem npm-Paket `pyodide` und wird beim Bauen nach
  `/lt4/pyodide/<version>/` kopiert (Vite-Plugin `apps/client/lt4-pyodide-plugin.ts`). Der Server
  liefert diese Dateien mit langem Cache aus. Pakete lädt Pyodide von
  `cdn.jsdelivr.net/pyodide/v<version>/full/`.
- Tests: `apps/server/src/lt4/code-run/code-run.spec.ts`.
