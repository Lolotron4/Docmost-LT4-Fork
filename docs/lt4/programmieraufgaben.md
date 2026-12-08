# Programmieraufgaben mit Tests

Ab LT4 v1.29.0 wird der Block **Code ausführen** (Python/JavaScript, siehe
[code-ausfuehren.md](code-ausfuehren.md)) zur richtigen Programmieraufgabe: mit Testfällen,
versteckten Tests, Musterlösung, Abgabe, Ergebnisübersicht und Punkten in der Notenübersicht.

## Für Lehrkräfte: Aufgabe anlegen

1. `/python` oder `/javascript` einfügen. Der Code im Block ist der **Startcode** für die Klasse.
2. Zahnrad → Reiter **Aufgabe & Tests**:
   - **Arbeitsauftrag** steht über dem Code.
   - **Musterlösung**: nur für Personen mit Schreibrecht sichtbar und verschlüsselt gespeichert.
     „Code aus dem Block übernehmen“ hilft, wenn du die Lösung zuerst im Block geschrieben hast.
   - **Tests**: Jeder Test hat einen Namen, Punkte, **Eingaben** (eine pro Zeile, für `input()`
     bzw. `prompt()`), eine **erwartete Ausgabe** (leer = egal) und optional **Prüfcode**.
     - Python: `assert quadrat(3) == 9` oder `assert_equal(quadrat(3), 9)` (Meldung „Erwartet 9,
       erhalten 6“), `assert_close(wert, 3.14, 0.01)` für Kommazahlen.
     - JavaScript: `assert(bedingung, "Text")`, `assertEqual(ist, soll)`, `assertClose(...)`.
     - Ein Test ist bestanden, wenn das Programm ohne Fehler durchläuft, die Ausgabe passt und
       der Prüfcode keinen Fehler meldet.
   - Das Auge schaltet einen Test auf **versteckt**: Lernende sehen ihn nicht und können ihn nicht
     ausführen, auch nicht über die Entwicklertools (verschlüsselt in der Seite).
   - **Tests mit Musterlösung prüfen** zeigt pro Test, ob die Musterlösung besteht.
     **Erwartete Ausgaben ausfüllen** bzw. „Ausgabe der Musterlösung“ füllt die Ausgabe automatisch.
   - **Zeitlimit pro Test** und ob Lernende bei fehlgeschlagenen sichtbaren Tests die erwartete
     Ausgabe sehen.
3. Reiter **Abgabe**: „Lernende geben ihr Programm ab“ einschalten, pro Person oder pro Gruppe
   (wie beim Freitext). Die Höchstpunktzahl ist die Summe der Testpunkte.

Ohne Abgabe bleibt alles zum Üben: Lernende prüfen mit den sichtbaren Tests, nichts wird gespeichert.
Die bisherige einfache Aufgabe („erwartete Ausgabe“) funktioniert weiter; beim Öffnen des Dialogs
wird sie zu „Test 1“.

## Für Lernende

- Code ändern, **Ausführen** zum Ausprobieren, **Tests prüfen** zeigt jeden sichtbaren Test mit ✓/✗.
  Ein Klick auf einen fehlgeschlagenen Test zeigt Eingaben, erwartete und eigene Ausgabe und die
  Meldung.
- Der Code wird **automatisch auf dem Server gespeichert** (auch geräteübergreifend).
- **Abgeben** lässt vorher die sichtbaren Tests laufen und fragt nach. Danach ist der Code gesperrt;
  **Zurückziehen** geht, solange noch nicht geprüft wurde.
- Nach der Prüfung erscheinen Punkte, Feedback und das Ergebnis aller Tests. Bei versteckten Tests
  sieht man nur „bestanden“/„nicht bestanden“.

## Abgaben prüfen

Wer die Seite bearbeiten darf, sieht im Block den Knopf **Abgaben** (mit Zahl der offenen Abgaben).

- **Alle offenen prüfen** lässt jede Abgabe im eigenen Browser gegen **alle** Tests laufen,
  auch die versteckten. Der Server rechnet die Punkte selbst aus den Tests der Seite aus.
  **Alle neu prüfen** wiederholt das, z. B. nach einer Änderung an den Tests.
- Klick auf eine Zeile: Code, Ergebnis jedes Tests (mit Meldungen), Punkte anpassen, Feedback,
  **Zur Überarbeitung zurückgeben**, **Bewertung zurücknehmen**, **Löschen**.
- „Lernende benachrichtigen“ schickt eine Benachrichtigung (auch als Push).
- Die Punkte erscheinen in der **Notenübersicht** (Typ „Programmieraufgabe“); abgegebene, noch
  nicht geprüfte Abgaben zählen dort als offen.

## Prüfungsmodus

Im Prüfungsmodus werden versteckte Tests und Musterlösung gar nicht erst ausgeliefert. Nach Ende
der Prüfung bzw. bei der Abgabe gilt gespeicherter Code automatisch als abgegeben; danach lässt er
sich nicht mehr ändern.

## Warum laufen versteckte Tests erst beim Prüfen?

Der Code läuft nur im Browser, nie auf dem Server – so kann ein Programm dem Server nicht schaden.
Würden versteckte Tests im Browser der Lernenden laufen, könnten sie dort mitgelesen werden.
Darum laufen sie im Browser der Lehrkraft, wenn sie die Abgaben prüft.

## Client-App

In der LT4-Docs Client-App (ab 0.17.0) gibt es Tests zum Üben (sichtbare Tests, „Tests prüfen“).
Versteckte Tests, Musterlösung und Abgabe gibt es nur auf dem Server; vom Server importierte
versteckte Tests bleiben unverändert erhalten.

## Technik

- Aufgabe in den Knotenattributen (`task.tests`, `task.hidden`, `task.submit` …), Hilfsfunktionen in
  `packages/editor-ext/src/lib/code-run/code-run-utils.ts`.
- Versteckte Tests + Musterlösung: AES-256-GCM, Schlüssel aus `APP_SECRET`, Workspace-ID gebunden
  (`apps/server/src/lt4/code-task/code-task-seal.ts`). Lesen nur mit Schreibrecht auf eine Seite,
  in deren gespeichertem Inhalt genau dieser Text steht. **Hinweis:** Wird eine Sicherung auf einem
  Server mit anderem `APP_SECRET` eingespielt, sind versteckte Tests dort nicht lesbar.
- Abgaben: Tabelle `lt4_code_submissions` (Migration `20261208T101500-lt4-code-submissions`),
  API `/api/code-task/*`, Notenquelle `CodeTaskGradeSource`, Benachrichtigung `lt4.code_feedback`.
- Testläufer im Browser: `apps/client/src/lt4/code-run/code-tests.ts` (Worker bekommt den
  Prüfcode, Python als `test.py` im selben Namensraum, JavaScript an den Code angehängt).
- Tests: `apps/server/src/lt4/code-task/code-task.spec.ts`.
