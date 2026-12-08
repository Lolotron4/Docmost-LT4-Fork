# Prüfungsmodus

Der Prüfungsmodus schaltet eine Seite für eine feste Zeit frei – zum Beispiel für eine Klassenarbeit, einen Test oder eine Lernzielkontrolle. Er baut auf den vorhandenen Aufgabenblöcken auf (Lückentext, Auswahlfragen, Zuordnen, Rechenaufgaben, Funktionen-Aufgabe, Freitext) und wertet sie wie die Notenübersicht.

## Einrichten (Lehrkraft)

1. Eine Seite mit den Aufgaben anlegen. Die Aufgaben sollten **pro Person** (oder pro Gruppe) speichern, sonst zählen sie nicht.
2. Seitenmenü **…** > **Prüfung erstellen**.
3. Einstellen:
   - **Zeitlimit** in Minuten.
   - **Andere Seiten sperren**: alle anderen Seiten (empfohlen), nur Seiten im selben Bereich oder gar nicht.
   - **Hinweise für Lernende** (erscheinen vor dem Start und oben in der Prüfung).
   - **Gilt auch für Personen mit Schreibrecht** – wie bei den Lernpfaden: sonst gilt jede Person, die die Seite bearbeiten darf, als Lehrkraft.
4. **Speichern und jetzt starten** – oder nur speichern und später über die Leiste **Jetzt starten** bzw. **Start planen** (Datum und Uhrzeit).

Ab dem Erstellen ist die Seite für Lernende gesperrt: sie sehen eine Warteseite mit Zeitlimit und Hinweisen. Unterseiten der Prüfungsseite (z. B. „Lösungen“) bleiben bis zur Freigabe der Ergebnisse gesperrt.

## Während der Prüfung

**Lernende**

- Die Seite öffnet sich beim Start von selbst. Wer gerade auf einer anderen Seite ist, wird automatisch zur Prüfung geleitet.
- Oben stehen Restzeit (die letzten 5 Minuten rot) und **Abgeben**.
- Lösungen sind **nicht** in der Seite enthalten: Der Server schickt eine bereinigte Fassung ohne richtige Antworten, ohne Musterlösung und ohne „Prüfen“/„Lösung zeigen“. Live-Editor, Verlauf, Export, Kopieren, Kommentare und Suche liefern den echten Inhalt nicht aus.
- Andere Seiten sind (je nach Einstellung) gesperrt, auch über Links, die Suche und den Export.
- Antworten werden wie gewohnt laufend gespeichert.

**Lehrkraft**

- Die Leiste oben zeigt Status und Restzeit. **Zeit**: +5/+10/+15 Minuten für alle (oder −5).
- **Überblick**: wer arbeitet, wer abgegeben hat, Punkte und Note (nur für die Lehrkraft sichtbar), CSV-Export.
- Pro Person (Menü **…** in der Übersicht): **Zusatzzeit** (z. B. Nachteilsausgleich), **Wieder öffnen** (z. B. nach versehentlicher Abgabe oder technischen Problemen) und **Jetzt abgeben**.
- **Jetzt beenden** beendet die Prüfung für alle sofort.

## Abgabe

- **Selbst abgeben**: nach einer Bestätigung sind die Antworten eingefroren.
- **Zeit abgelaufen**: die Prüfung gilt automatisch als abgegeben. Antworten, die gerade unterwegs sind, nimmt der Server noch 15 Sekunden lang an.
- Freitext-Entwürfe werden dabei automatisch **abgegeben**, damit sie bewertet werden können.
- Danach lehnt der Server jede Änderung an den Antworten ab. Lernende sehen ihre Antworten nur noch zum Lesen und dürfen wieder andere Seiten öffnen.

## Ergebnisse freigeben

**Ergebnisse freigeben** (in der Leiste) beendet eine noch laufende Prüfung und macht die Seite für Lernende wieder normal sichtbar. Oben steht dann ihr Ergebnis: Punkte, Prozent und Note (Notenschlüssel des Bereichs aus der Notenübersicht). Lösungen sind so sichtbar, wie es in den einzelnen Aufgaben eingestellt ist. Freitexte zählen, sobald sie bewertet sind.

**Ergebnisse wieder verbergen** nimmt die Freigabe zurück.

## Zurücksetzen und entfernen

- **Prüfung zurücksetzen** (Zahnrad in der Leiste): Startzeiten und Abgaben werden gelöscht, auf Wunsch auch alle Antworten auf der Seite. Danach kann die Prüfung neu gestartet werden.
- **Prüfungsmodus entfernen** (in den Einstellungen): die Seite wird wieder eine normale Seite, Antworten bleiben.

## Wer nimmt teil?

Alle Mitglieder des Bereichs, die die Seite sehen dürfen und keine Lehrkraft sind. Wer nur einen Teil der Klasse prüfen will, beschränkt die Seite über die Seitenrechte (Berechtigungen pro Seite) auf die passende Gruppe.

## Grenzen

- **Funktionen-Aufgabe**: der gesuchte Funktionsterm steckt im gezeichneten Graphen und lässt sich nicht entfernen, ohne den Graphen zu zerstören.
- **Rechenaufgaben**: die Formeln bleiben in der Seite (sie sind die Aufgabe selbst); „Prüfen“, „Lösung“ und „neue Zahlen“ sind aber aus.
- **Reaktionsgleichung, Molekül, Physik-Formel**: „Prüfen“ und „Lösung“ sind aus, Aufgaben-Gleichungen kommen ohne Koeffizienten an und bei der Aufgabe „Name“ fehlt der Name. Die Formeln selbst bleiben (sie sind die Aufgabe), ausrechnen bzw. ausgleichen kann man sie also weiterhin.
- **Sprachaufnahme**: Aufnahmen laufen über eine eigene Schnittstelle, die die Prüfungssperre noch nicht kennt; nach Prüfungsende ist eine Abgabe daher weiter möglich. Für Prüfungen besser keine Sprachaufnahme nutzen.
- Lückentext mit Wortliste: die Wörter bleiben sichtbar (sie gehören zur Aufgabe), ihre Zuordnung zu den Lücken nicht.
- Inhalte, die die Lehrkraft selbst als Text auf die Seite schreibt (z. B. ein ausgeklappter Abschnitt „Lösung“), entfernt der Prüfungsmodus nicht – dafür eine Unterseite nehmen, die ist bis zur Freigabe gesperrt.
- Öffentliche Gastlinks auf die Prüfungsseite umgehen die Sperre (wie bei den Lernpfaden). Für Prüfungen keinen Gastlink anlegen.
- Der Prüfungsmodus verhindert nicht, dass jemand ein anderes Gerät, einen anderen Browser oder ein anderes Programm nutzt.

## Technik

- Tabellen `lt4_exams` (eine Prüfung pro Seite, Einstellungen in `settings`, Zeiten `starts_at`/`ends_at`/`ended_at`/`released_at`) und `lt4_exam_attempts` (Beginn, Abgabe, Art der Abgabe, Zusatzzeit pro Person), Migration `20261208T081500-lt4-exams`.
- Server `apps/server/src/lt4/exam`: Regeln `exam-rules.ts`, bereinigter Inhalt `exam-sanitize.ts`, Tests `exam.spec.ts`. Sperrprüfung `exam-gate.ts`, eingebunden in `PageAccessService` (Ansehen, Bearbeiten), `/pages/info` (bereinigter Inhalt), Collaboration-Anmeldung, Suche, Export sowie die Speicher-Schnittstellen von Lückentext/Auswahlfragen/Zuordnen/Rechenaufgaben/Funktionen (`/api/cloze/*`) und Freitext.
- Automatische Abgabe: Prüfung alle 15 Sekunden im Server.
- API: `POST /api/exams/{page-state,my-active,config,save,start,unschedule,extend,end,release,reset,delete,submit,overview,person}`.
- Oberfläche `apps/client/src/lt4/exam`. Die Client-App ist nicht betroffen.

## Screenshots

Im Projektordner `lt4-pruefungsmodus/`: Einstellungen, Warteseite, Leiste der Lehrkraft, Prüfung aus Sicht der Lernenden (ohne Lösungen), automatische Rückleitung zur Prüfung, Übersicht während der Prüfung, Abgabe, Übersicht mit Ergebnissen und Ergebnis nach der Freigabe.
