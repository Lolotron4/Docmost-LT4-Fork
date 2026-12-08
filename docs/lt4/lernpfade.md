# Lernpfade

Ein Lernpfad schaltet Seiten nacheinander frei. Der nächste Schritt öffnet sich erst, wenn die Aufgaben im Schritt davor geschafft sind – zum Beispiel mindestens 60 % der Punkte im Lückentext.

## Einrichten (Lehrkraft)

1. Eine Seite als **Startseite** anlegen, z. B. „Lernpfad Bruchrechnung“.
2. Darunter pro Schritt eine **Unterseite** anlegen. Die Reihenfolge in der Seitenleiste ist die Reihenfolge der Schritte (per Drag & Drop änderbar).
3. Auf der Startseite: Seitenmenü **…** > **Lernpfad erstellen**.
4. Standardbedingung wählen und bei Bedarf für einzelne Schritte eine eigene Bedingung setzen. **Speichern**.

Schritt 1 ist immer offen. Jeder weitere Schritt hat eine Bedingung, die sich auf den Schritt **davor** bezieht:

| Bedingung | Bedeutung |
| --- | --- |
| Mindestpunktzahl | mindestens X % der Punkte im Schritt davor |
| Alle Aufgaben bearbeitet | jede Aufgabe im Schritt davor beantwortet (egal ob richtig) |
| Als erledigt markiert | die Person hat den Schritt davor mit **Als erledigt markieren** abgeschlossen |
| Immer offen | offen, sobald der Schritt davor offen ist |

Gezählt werden alle Aufgabenblöcke, die auch in der Notenübersicht zählen: Lückentext, Auswahlfragen, Zuordnen, Funktionen-Aufgabe, Rechenaufgaben, Chemie/Physik-Aufgaben (Reaktionsgleichung, Molekül, Physik-Formel) und Freitext – sofern sie **pro Person** oder **pro Gruppe** speichern. Bei Gruppen-Blöcken zählt das Ergebnis der eigenen Gruppe. Ein Freitext, der noch nicht bewertet ist, zählt mit 0 Punkten („wartet auf Bewertung“).

Hat der Schritt davor **keine** gewerteten Aufgaben (z. B. nur Text oder ein Video), gilt bei „Mindestpunktzahl“ und „Alle Aufgaben bearbeitet“ automatisch „Als erledigt markiert“.

Unterseiten eines Schritts sind zusammen mit ihm gesperrt.

## Was Lernende sehen

- Auf der Startseite eine Übersicht aller Schritte mit Fortschritt, offene Schritte sind verlinkt.
- Oben auf jedem Schritt eine Leiste: Schritt x von y, Punkte, was für den nächsten Schritt fehlt, und **Weiter**, sobald er offen ist. Nach dem Prüfen einer Aufgabe aktualisiert sich die Leiste sofort.
- In der Seitenleiste ein Schloss hinter gesperrten und einen Haken hinter geschafften Schritten.
- Öffnet man einen gesperrten Schritt (z. B. über einen Link), erscheint statt der Seite ein Hinweis, was zu tun ist. Die Seite öffnet sich automatisch, sobald der Schritt frei ist.

## Fortschritt und Freischalten von Hand

Auf der Startseite oder einem Schritt: **Fortschritt**. Die Tabelle zeigt alle Lernenden des Bereichs mit Prozent pro Schritt (grün = geschafft, blau = offen, grau = gesperrt).

- Klick auf einen Schritt > **Für … freischalten**: der Schritt ist für diese Person offen, auch wenn die Bedingung fehlt (z. B. nach Krankheit). Ein Schlüssel zeigt Freischaltungen von Hand.
- **Fortschritt zurücksetzen** (pro Person oder alle) löscht „Erledigt“ und Freischaltungen von Hand. Antworten in den Aufgaben bleiben und zählen weiter.

## Wer ist ausgenommen?

Wer die Startseite **bearbeiten** darf, gilt als Lehrkraft: sieht alle Schritte (Hinweis „Ansicht Lehrkraft“), verwaltet den Pfad und steht nicht in der Fortschrittstabelle.

Dürfen Lernende im Bereich selbst bearbeiten, in den Einstellungen **Gilt auch für Personen mit Schreibrecht** einschalten. Dann sind nur Bereichs-Admins, Workspace-Owner/-Admins und wer den Pfad angelegt hat ausgenommen.

## Wo greift die Sperre?

Die Sperre prüft der Server, nicht nur die Oberfläche: Seite öffnen, Live-Editor, Kommentare, Anhänge, Export (einzeln und ganzer Bereich), Suche (gesperrte Schritte erscheinen nicht in den Treffern) und die Aufgaben-Schnittstellen. Titel gesperrter Schritte bleiben in der Seitenleiste sichtbar, damit man den Weg sieht.

Grenzen: Wer die Startseite bearbeiten darf, kann die Schritte umsortieren oder verschieben – damit ändert sich auch der Pfad. Öffentliche Gastlinks auf einen Schritt umgehen die Sperre (sie gelten für Gäste ohne Konto).

## Technik

- Tabellen `lt4_learning_paths` (ein Pfad pro Startseite, Bedingungen in `settings`) und `lt4_learning_path_progress` („done“ und „unlock“ pro Person), Migration `20261207T050000-lt4-learning-paths`.
- Server `apps/server/src/lt4/learning-path` (Regeln in `learning-path-rules.ts`, Tests in `learning-path-rules.spec.ts`), Sperrprüfung `learning-path-gate.ts` – eingebunden in `PageAccessService`, Collaboration-Anmeldung, Suche und Export.
- Punkte kommen aus den Notenquellen (`apps/server/src/lt4/grades/grade-source.ts`); neue Aufgabenblöcke mit Notenquelle zählen automatisch mit.
- API: `POST /api/learning-paths/{page-state,space-state,config,save,delete,done,progress,unlock,reset}`.
- Oberfläche `apps/client/src/lt4/learning-path`.
