# Vorlesen und Sprachaufnahme (LT4-Docs v1.28.0)

Zwei Funktionen für Sprachen, Leseförderung und Barrierefreiheit:

1. **Vorlesen** – jede Seite oder ein markierter Text wird von der Sprachausgabe des Browsers vorgelesen.
2. **Sprachaufnahme-Block** – Lernende nehmen eine mündliche Antwort auf und geben sie ab, die Lehrkraft
   hört sie an, gibt Feedback und Punkte. Die Punkte erscheinen in der [Notenübersicht](notenuebersicht.md).

## Vorlesen

- **Ganze Seite:** Seitenmenü (drei Punkte oben rechts) › **Seite vorlesen**. Gelesen wird der Titel und
  danach der Text (Überschriften, Absätze, Listen, Tabellen). Code-Blöcke und Formeln werden übersprungen.
- **Markierter Text:** Text markieren › Lautsprecher-Symbol im Auswahlmenü. Das geht auch mit reinem
  Leserecht.
- Während des Vorlesens erscheint unten eine **Leiste**: Pause/Weiter, Satz zurück/vor, Stopp,
  Geschwindigkeit (0,5× bis 2×) und **Stimme**. Der aktuelle Satz wird blau markiert, das aktuelle Wort gelb
  (wenn der Browser Wortgrenzen meldet), die Seite scrollt mit. `Esc` beendet das Vorlesen.
- Gewählte Stimme und Geschwindigkeit merkt sich der Browser. Ohne gewählte Stimme wird eine Stimme in der
  Sprache der Oberfläche genommen.

**Datenschutz:** Der Text wird nicht an den LT4-Server geschickt. Gelesen wird mit den Stimmen des
Betriebssystems bzw. Browsers. Stimmen mit ☁ in der Auswahl sind Online-Stimmen des Browser-Herstellers
(z. B. „Google …“ in Chrome, „… Online (Natural)“ in Edge) – dafür geht der Text an Google bzw. Microsoft.
Für Schulgeräte am besten eine lokale Stimme (ohne ☁) wählen.

**Browser:** Chrome, Edge, Safari und Firefox (Windows, macOS, Android, iOS). Unter Linux braucht Firefox/
Chromium installierte Sprachpakete (speech-dispatcher, z. B. `espeak-ng`). Welche Sprachen verfügbar sind,
hängt vom Gerät ab (Windows: Einstellungen › Zeit und Sprache › Sprache › Sprachpaket mit „Sprachausgabe“).

## Sprachaufnahme-Block

Einfügen mit `/` › **Sprachaufnahme** (Suchwörter: audio, mündlich, aussprache, sprechen).

### Einstellungen (Stift-Symbol)

| Feld | Bedeutung |
| --- | --- |
| Titel, Aufgabe | Überschrift und Arbeitsauftrag |
| Text zum Vorlesen oder Nachsprechen | wird groß hervorgehoben; mit „Anhören“ und „Langsam“ (0,7×) vorlesbar |
| Sprache des Textes | z. B. Englisch (GB) – dafür wird eine passende Stimme gesucht |
| Lernende dürfen sich den Text vorlesen lassen | ausschalten, wenn die Aussprache geprüft wird (Bearbeitende können weiter anhören) |
| Höchstlänge | 5 Sekunden bis 10 Minuten (Standard 2 Minuten); die Aufnahme stoppt automatisch |
| Versuche | 0 = beliebig oft neu aufnehmen, sonst höchstens so viele Aufnahmen; nach „Zur Überarbeitung“ ist immer ein neuer Versuch erlaubt |
| Punkte | 0 = nur Feedback; mit Punkten zählt der Block in der Notenübersicht |
| Aufnahmen speichern | pro Person oder pro Gruppe (eine gemeinsame Aufnahme je Gruppe, Gruppen wählbar) |
| Erwartungshorizont / Kriterien | Hinweise zum Bewerten; Lernende sehen sie nie, nach der Bewertung oder immer |

### Für Lernende

1. **Aufnahme starten** – beim ersten Mal fragt der Browser nach dem Mikrofon. Während der Aufnahme laufen
   Zeit und Pegel mit, **Stopp** beendet sie.
2. Die Aufnahme wird sofort gespeichert (noch nicht abgegeben) und kann angehört, gelöscht oder neu
   aufgenommen werden.
3. **Abgeben** sperrt die Aufnahme. Solange sie nicht bewertet ist, lässt sich die Abgabe zurückziehen.
4. Nach der Bewertung erscheinen Feedback und Punkte direkt im Block, dazu eine Benachrichtigung.

Ohne Anmeldung (z. B. über einen öffentlichen Link) kann nur zum Üben aufgenommen und angehört werden;
gespeichert wird dann nichts.

### Für Lehrkräfte

Das Symbol **Anhören und bewerten** (mit roter Zahl für offene Abgaben) öffnet die Übersicht: links alle
Personen bzw. Gruppen mit Status und Länge der Aufnahme, rechts Player (mit 0,75×/1,25×/1,5×), Feedback
und Punkte. Aktionen wie beim [Freitext](freitext.md): **Bewerten**, **Zur Überarbeitung zurückgeben**,
Bewertung zurücknehmen, Aufnahme löschen (die Person kann dann von vorn beginnen). Unten steht, wer noch
nichts aufgenommen hat.

### Rechte und Speicherung

- Aufnehmen und abgeben kann jede Person, die die Seite **lesen** darf.
- Anhören darf man die eigene Aufnahme (bzw. die der eigenen Gruppe); alle Aufnahmen hören und bewerten
  nur Personen, die die Seite **bearbeiten** dürfen.
- Die Audiodateien liegen im normalen Dateispeicher unter `<Workspace>/lt4-voice/<Seite>/<Block>/`
  (lokal also in `DATA_DIR`, bei S3 im Bucket), die Metadaten in der Tabelle `lt4_voice_answers`.
  Beim Neu-Aufnehmen und Löschen wird die alte Datei entfernt.
- Format: WebM/Opus (Chrome, Edge, Firefox) bzw. MP4/AAC (Safari), etwa 0,5 MB pro Minute, höchstens 15 MB.
  Safari spielt WebM-Aufnahmen erst ab Version 18.4 ab; im Zweifel zum Anhören Chrome oder Firefox nutzen.
- Aufnehmen funktioniert nur über **HTTPS** (oder `localhost`).

### API

Alle Aufrufe unter `/api/voice/…` (angemeldet): `mine`, `upload` (multipart: `pageId`, `voiceId`, `scope`,
`groupId`, `durationMs`, `file`), `submit`, `withdraw`, `discard`, `GET audio?pageId&voiceId&scopeKey`
(mit Range-Unterstützung), `grade`, `reset`, `results`.

## Client-App (ab 0.16.0)

- **Vorlesen** über das Lautsprecher-Symbol in der Symbolleiste (Auswahl oder ganze Seite). Das nutzt die
  Sprachausgabe des Systems: Windows und macOS ja; unter Linux (WebKitGTK) und Android gibt es in der
  App-Ansicht meist keine Sprachausgabe – dann fehlt das Symbol.
- Der **Sprachaufnahme-Block** wird angezeigt und kann bearbeitet werden; Aufnehmen geht dort nur **zum
  Üben** (bleibt auf dem Gerät, solange die Seite offen ist). Abgeben und Bewerten gibt es nur auf dem
  Server. Android fragt beim ersten Aufnehmen nach dem Mikrofon, macOS ebenso.

## Screenshots

Im Projektordner `lt4-vorlesen-sprachaufnahme/`.
