# Freitext-Antworten mit Feedback

Ein Block mit einer offenen Frage. Lernende schreiben ihre Antwort in eigenen Worten und geben sie ab; wer die Seite bearbeiten darf (z. B. die Lehrkraft), gibt Feedback, vergibt Punkte oder gibt die Antwort zur Überarbeitung zurück.

## Einfügen und bearbeiten

1. Im Editor `/` tippen und **Freitext-Antwort** wählen (Suchbegriffe: freitext, antwort, aufsatz, offene frage, feedback, punkte).
2. Der Bearbeiten-Dialog öffnet sich:

| Einstellung | Wirkung |
|---|---|
| Titel | Überschrift des Blocks, z. B. „Erörterung“ |
| Aufgabe | die Frage bzw. Aufgabenstellung |
| Punkte | Höchstpunktzahl (halbe Punkte erlaubt). **0 = nur Feedback**, ohne Punkte |
| Mindestzahl / Höchstzahl Wörter | optionale Grenzen; Abgeben geht erst, wenn sie passen (0 = keine Grenze) |
| Musterlösung | erwartete Antwort oder Bewertungshinweise; beim Bewerten immer sichtbar |
| Musterlösung für Lernende zeigen | **nachdem ihre Antwort bewertet wurde** (Standard), **immer** (Selbstkontrolle) oder **nie** |
| Antworten speichern | **pro Person** oder **pro Gruppe** (eine gemeinsame Antwort und Bewertung je Gruppe; Gruppen lassen sich einschränken) |

Später ändert man den Block über den Stift oben rechts.

## Für Lernende

- Antwort ins Textfeld schreiben. Sie wird nach kurzer Pause automatisch als **Entwurf** gespeichert (auch mit nur Leserecht auf der Seite). Unten stehen Wortzahl und ggf. die Grenzen.
- **Abgeben** (mit Rückfrage) sperrt die Antwort. Solange sie noch nicht bewertet ist, kann man sie mit **Abgabe zurückziehen** wieder öffnen.
- Nach der Bewertung erscheinen Feedback und Punkte direkt im Block (grün), dazu eine Benachrichtigung in der Glocke.
- Wird die Antwort **zur Überarbeitung zurückgegeben**, erscheint das Feedback orange; die Antwort ist wieder bearbeitbar und wird mit **Erneut abgeben** neu eingereicht.
- Pro Gruppe: Alle Mitglieder schreiben am selben Text (Änderungen anderer erscheinen nach ~10 Sekunden, solange man gerade nicht tippt). Wer in mehreren passenden Gruppen ist, wählt oben im Block.

Ohne Anmeldung (Gastlinks) und in der Desktop-/Android-App bleibt die Antwort nur in diesem Browser bzw. auf diesem Gerät; Abgeben und Feedback gibt es dort nicht.

## Bewerten

Wer die Seite bearbeiten darf, sieht oben im Block das Symbol **Antworten bewerten**; ein roter Zähler zeigt, wie viele Abgaben auf Feedback warten.

- Links stehen alle Personen bzw. Gruppen mit Status (**Entwurf**, **Abgegeben**, **Zur Überarbeitung**, **Bewertet**) und darunter, wer noch gar nichts geschrieben hat.
- Rechts: die Antwort, Feedback-Feld, Punkte (z. B. 7,5 / 10) und die Knöpfe
  - **Bewerten**: speichert Feedback und Punkte, sperrt die Antwort, springt zur nächsten offenen Abgabe
  - **Zur Überarbeitung zurückgeben** (braucht Feedback): Lernende können wieder schreiben
  - bei bewerteten Antworten **Änderungen speichern** (Feedback/Punkte korrigieren) und **Bewertung zurücknehmen**
  - Papierkorb: Antwort samt Feedback löschen, damit neu begonnen werden kann
- **Benachrichtigen** (Standard an) schickt beim Bewerten bzw. Zurückgeben eine Benachrichtigung an die Person bzw. alle Gruppenmitglieder.
- Oben: Anzahl je Status und Durchschnittspunkte, Musterlösung zum Aufklappen.

## Peer-Feedback

Im Bearbeiten-Dialog lässt sich einschalten, dass Lernende die abgegebenen Antworten anderer nach Kriterien bewerten, auf Wunsch anonym. Siehe [peer-feedback.md](peer-feedback.md).

## Hinweise

- Musterlösung und Einstellungen stehen im Seiteninhalt (wie die Lösungen beim Lückentext). Wer technisch versiert ist, kann sie mit Leserecht auslesen. Für Prüfungen mit hohem Einsatz ist der Block nicht gedacht.
- Word-, HTML- und Markdown-Export sowie die Suche enthalten Titel, Aufgabe und Punkte mit Schreiblinien, keine Musterlösung und keine Antworten.
- Eine kopierte Block-Kopie bekommt eine neue ID und startet leer.
- Technisch: Tabelle `lt4_freetext_answers` (eine Zeile pro Block und `scope_key` `u:<Person>` bzw. `g:<Gruppe>`), Schnittstelle `/api/freetext/*`. Bewertet = `status = 'graded'` mit `points`; `max_points` ist der Stand beim Bewerten. Daraus kann die Notenübersicht die Punkte einsammeln.
