# Umfragen und Abstimmungen

Ein Block für schnelle Abstimmungen direkt auf einer Seite, z. B. „Wohin geht die Klassenfahrt?“, „Welche Mods kommen auf den Server?“ oder „Wann machen wir das Update?“. Ergebnisse erscheinen live (alle paar Sekunden), auf Wunsch anonym.

## Einfügen

Im Editor `/` tippen und wählen:

- **Umfrage** (Suchbegriffe: umfrage, abstimmung, vote, wahl)
- **Terminumfrage** (Suchbegriffe: termin, datum, doodle, treffen)

Der Bearbeiten-Dialog öffnet sich sofort. Später ändert man die Umfrage über den Stift oben rechts (nur mit Schreibrecht auf der Seite).

## Arten

| Art | Abstimmen |
|---|---|
| **Eine Option** | Alle wählen genau eine Option. |
| **Mehrere Optionen** | Alle wählen eine oder mehrere Optionen, optional höchstens *n* („Höchstens wählbar pro Person“, 0 = beliebig). |
| **Terminumfrage** | Pro Termin (Datum, optional Uhrzeit und Hinweis) **Ja**, **Vielleicht** oder **Nein**. Ein Klick auf das Kästchen wechselt Ja → Vielleicht → Nein → leer. „Vielleicht“ lässt sich abschalten. Neue Termine schlagen automatisch den nächsten Tag vor. |

Abgestimmt wird mit dem Knopf **Abstimmen**. Die beliebteste Option (bei Terminen: meiste Ja, bei Gleichstand zählt Vielleicht) bekommt einen Pokal und wird grün hinterlegt.

## Einstellungen

| Einstellung | Wirkung |
|---|---|
| Anonyme Umfrage | Niemand sieht, wer wie abgestimmt hat – auch nicht, wer die Seite bearbeiten darf. Angezeigt werden nur Zahlen. Stimmen, die in einer anonymen Umfrage abgegeben wurden, bleiben anonym, auch wenn die Umfrage später auf „nicht anonym“ gestellt wird. |
| Wer sieht die Ergebnisse? | **Alle, sofort (live)** · **Alle, nach der eigenen Stimme** · **Alle, erst nach dem Ende** · **Nur wer die Seite bearbeiten darf**. Wer die Seite bearbeiten darf, sieht die Ergebnisse immer. |
| Stimme ändern erlauben | Solange die Umfrage läuft, kann man die Stimme ändern oder zurückziehen. Aus = jede Person stimmt genau einmal ab. |
| Endet automatisch | Datum und Uhrzeit, ab der niemand mehr abstimmen kann. |
| Wer darf abstimmen? | Gruppen auswählen (z. B. „Serverteam“). Leer = alle, die die Seite öffnen können. Andere sehen die Umfrage, können aber nicht abstimmen. |

Abstimmen dürfen alle, die die Seite sehen – auch mit nur Leserecht. Ohne Anmeldung (Gastlinks) sieht man nur die Optionen.

## Ergebnisse

- Bei **Eine Option / Mehrere Optionen** zeigt jede Zeile einen Balken mit Anzahl und Prozent (Anteil der Abstimmenden). Ohne Anonymität stehen die Kürzel der Personen daneben, beim Darüberfahren die Namen.
- Bei **Terminumfragen** entsteht eine Tabelle: oben die eigene Zeile, darunter alle anderen (ohne Anonymität), unten die Summe (Ja, in Klammern Vielleicht).
- Wer die Seite bearbeiten darf, sieht unter der Umfrage, wer noch nicht abgestimmt hat (bei anonymen Umfragen nur die Anzahl).

## Beenden, wieder öffnen, zurücksetzen

Nur mit Schreibrecht:

- **Schloss** oben rechts: Umfrage beenden. Danach kann niemand mehr abstimmen; erneuter Klick öffnet sie wieder (ein abgelaufenes Ende wird dabei entfernt).
- Beim Beenden entsteht ein Eintrag im Audit-Log, und Webhooks mit dem Ereignis **Abstimmung beendet** melden das Ergebnis, z. B. in Discord (siehe [Webhooks](webhooks.md)).
- **Papierkorb** im Fußbereich: alle Stimmen löschen.

## Hinweise

- Die Stimmen stehen nicht im Seiteninhalt, sondern in der Tabelle `lt4_poll_votes` (eine Zeile pro Person und Umfrage). Darum tauchen sie weder im Seitenverlauf noch im Export auf.
- Der Server prüft jede Stimme gegen den gespeicherten Seiteninhalt (Optionen, Ende, Gruppen, Höchstzahl). Eine frisch eingefügte Umfrage ist nach wenigen Sekunden gespeichert; bis dahin steht „Die Umfrage wird gespeichert …“ im Block.
- Werden Optionen gelöscht, zählen Stimmen dafür nicht mehr. Eine kopierte Umfrage bekommt eine neue ID und startet ohne Stimmen.
- Anonym heißt: Die Oberfläche und die Schnittstelle geben keine Namen heraus. Wer direkten Zugriff auf die Datenbank hat, kann die Zuordnung technisch trotzdem sehen (sie ist nötig, damit niemand doppelt abstimmt).
- Word-, HTML- und Markdown-Export sowie die Suche enthalten Frage und Optionen, keine Stimmen.
- In der Desktop-/Android-App (LT4-Docs Client ab 0.10.0) lassen sich Umfragen anlegen und bearbeiten; abgestimmt wird dort nur lokal auf dem Gerät. Nach dem Import auf den Server stimmen alle ab.
- Schnittstelle: `POST /api/polls/state` (alle Umfragen einer Seite), `/polls/vote`, `/polls/retract`, `/polls/reset`, `/polls/closed`.
