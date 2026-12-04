# Lückentext

Ein Block für Übungen, Tests und Gruppenarbeiten: Anweisung, Wortliste und ein Text mit Lücken, die Lesende ausfüllen.

## Einfügen und bearbeiten

1. Im Editor `/` tippen und **Lückentext** wählen (Suchbegriffe: lückentext, cloze, übung, quiz).
2. Im Dialog Titel (z. B. „Frage 1“), Anweisung und den **Text mit Lücken** eingeben.
   - Jede Lücke steht in eckigen Klammern: `beginnt ein [Stromfluss].`
   - Mehrere richtige Antworten mit `|`: `[Loch|Defektelektron]` (die erste erscheint in der Wortliste und als Lösung).
   - Eine echte eckige Klammer schreibt man `\[` bzw. `\]`.
3. Optional **Zusätzliche Wörter (Ablenker)**, durch Komma getrennt.
4. Später ändert man den Block über den Stift oben rechts (nur mit Schreibrecht auf der Seite).

Einstellungen im Dialog:

| Einstellung | Wirkung |
|---|---|
| Antworten speichern | siehe unten |
| Eingabe der Antworten | Eintippen oder Auswahl aus der Wortliste (Dropdown) |
| Wortliste anzeigen | gemischte Liste der Lösungswörter + Ablenker; benutzte Wörter werden durchgestrichen |
| Groß- und Kleinschreibung beachten | standardmäßig aus („loch“ = „Loch“) |
| Lesende dürfen ihre Antworten prüfen | Knopf **Prüfen**: grün/rot je Lücke und „x von y richtig“ |
| Lesende dürfen die Lösung anzeigen | Knopf **Lösung zeigen** (standardmäßig aus) |

## Speicherarten

| Art | Gedacht für | Verhalten |
|---|---|---|
| **Pro Person** | Übungen, Tests | Jede Person hat eigene Antworten (auch mit nur Leserecht). |
| **Für alle: Bearbeitung** | gemeinsames Ausfüllen (ganze Klasse) | Eine gemeinsame Fassung, die alle mit Zugriff (auch nur Leserecht) zusammen ausfüllen. Änderungen anderer erscheinen nach spätestens ~10 Sekunden. |
| **Für alle: Lösungen** | Lösungen | Ausfüllen darf nur, wer die Seite bearbeiten darf. Alle anderen sehen sofort die Lösung: In den Lücken stehen die richtigen Antworten (grün), auch wenn noch nichts eingetragen wurde. |
| **Pro Gruppe** | Gruppenarbeit | Mitglieder einer Gruppe (Einstellungen > Gruppen, ohne „Jeder“) teilen die Antworten. Im Dialog lassen sich die Gruppen einschränken. Wer in mehreren passenden Gruppen ist, wählt oben im Block die Gruppe. Änderungen anderer erscheinen nach spätestens ~10 Sekunden. |
| **Nicht speichern** | wiederholtes Üben | Nichts wird gespeichert; nach dem Neuladen ist alles leer. |

Ohne Anmeldung (Gastlinks), offline oder in der Desktop-/Android-App bleiben die Antworten nur in diesem Browser bzw. auf diesem Gerät.

## Ergebnisse

Wer die Seite bearbeiten darf, sieht oben im Block das Diagramm-Symbol **Ergebnisse**: pro Person bzw. Gruppe die richtigen und ausgefüllten Lücken, wie oft geprüft wurde und wann zuletzt geändert. Ein Klick auf eine Zeile zeigt jede Antwort (Lösung als Hinweis beim Darüberfahren). Darunter steht, wer bzw. welche Gruppe noch nicht geantwortet hat. Einzelne Antworten lassen sich löschen, damit jemand neu beginnen kann.

Ausgewertet wird immer gegen den gespeicherten Seiteninhalt; wer die Lösungen nachträglich korrigiert, sieht die Punkte sofort neu berechnet.

## Hinweise

- Die Lösungen stehen im Seiteninhalt. Wer technisch versiert ist, kann sie dort finden; für Prüfungen mit hohem Einsatz ist der Block nicht gedacht.
- Word-Export, HTML/Markdown-Export und Suche enthalten den Text mit leeren Lücken (`________`), keine Lösungen.
- Antworten liegen in der Tabelle `lt4_cloze_answers` (Schlüssel: Seite, Block-ID, `u:<Person>` / `g:<Gruppe>` / `all`). Wird ein Block kopiert, bekommt die Kopie eine neue ID und startet leer.
