# Timer-Block für Arbeitsphasen

Der Timer-Block zeigt einen großen Countdown direkt auf der Seite. Alle, die die
Seite offen haben, sehen **dieselbe Zeit live** – Schülerinnen und Schüler am
eigenen Gerät genauso wie die Lehrkraft am Beamer.

## Einfügen

Im Editor `/timer` tippen:

- **Timer** – feste Dauer (z. B. 15 Minuten) für eine Arbeitsphase.
- **Countdown bis Termin** – zählt bis zu Datum und Uhrzeit herunter, z. B. bis
  zur Abgabefrist. Läuft automatisch, ohne Start.

Nach dem Einfügen öffnet sich der Dialog „Timer einstellen“ (Titel, Dauer bzw.
Termin, Gong am Ende). Später über den Stift wieder erreichbar.

## Steuern

Wer die Seite **bearbeiten** darf, sieht die Knöpfe *Start*, *Pausieren*,
*Fortsetzen*, *+1 Min.* und *Zurücksetzen*, vor dem Start auch Schnellwahl
(1, 3, 5, 10, 15, 20, 30, 45 Min.). Das klappt auch im Lesemodus, ohne erst auf
„Bearbeiten“ umzuschalten. Personen mit Leserecht sehen nur die Uhr.

- In der letzten Minute wird die Zahl orange, am Ende rot mit „Die Zeit ist um!“.
- Gong am Ende (abschaltbar pro Block; jede Person kann ihn über das
  Lautsprecher-Symbol für sich stummschalten). Browser spielen Töne erst, wenn
  man auf der Seite schon einmal geklickt hat.
- **Vollbild** (Pfeile-Symbol) für Beamer oder Tafel.

## Technik

- Knoten `timer` in `packages/editor-ext/src/lib/timer`, Darstellung in
  `apps/client/src/lt4/timer` (auch von der LT4-Docs-App genutzt).
- Der Zustand (läuft/pausiert, Endzeitpunkt) steht in den Attributen des Blocks
  und wird über die gemeinsame Bearbeitung an alle verteilt. Keine neue Tabelle,
  keine Migration.
- Geräteuhren gehen oft falsch: Die Web-App gleicht ihre Uhr mit dem Server ab
  (Date-Header von `/api/health/live`), Abweichung etwa eine halbe Sekunde.
- Word-/HTML-/Markdown-Export und Suche enthalten eine Zeile wie
  „⏱ Arbeitsphase: 15:00“ bzw. „⏱ Abgabe: bis Fr., 11.12.2026, 08:00“.
- In der LT4-Docs-App (ab 0.6.0) läuft der Timer lokal mit der Gerätezeit.
