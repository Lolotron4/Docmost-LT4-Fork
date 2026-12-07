# Link-Vorschauen (Karte und Erwähnung)

Seit LT4-Docs v1.27.0 lassen sich eingefügte Links als **Vorschau** anzeigen. Die Funktion
stammt aus dem freien Docmost-Kern (Version 0.98.1, AGPL) und wurde unverändert übernommen;
LT4 ergänzt deutsche Texte, die Anzeige in der Client-App und den Schalter in
`docker-compose.lt4.yml`.

## So geht's

1. Eine Adresse (`https://…`) in eine leere Zeile oder in Text einfügen (Strg+V).
2. Unter dem Link erscheint **„Einfügen als“**:
   - **URL** – normaler Link (Standard, Enter oder Esc behält ihn).
   - **Erwähnung** – kleiner Link im Fließtext mit Seitensymbol und Seitentitel.
   - **Karte** – eigener Block mit Titel, Beschreibung, Vorschaubild und Adresse.
   - **Einbetten** – bei bekannten Diensten (YouTube, Google Docs …) als Einbettung.
3. Der Server holt Titel, Beschreibung, Bild und Symbol der Seite und speichert sie
   im Dokument. Wer die Seite später liest, löst keinen neuen Abruf aus.

Eine ausgewählte Karte oder Erwähnung zeigt eine kleine Leiste:
**Anzeigen als** (Karte / Erwähnung / Link), **Vorschau aktualisieren** und **Link öffnen**.
Normale Links lassen sich über ihr Link-Menü ebenfalls nachträglich in eine Karte oder
Erwähnung umwandeln.

Links zu GitHub- und GitLab-Inhalten bekommen weiterhin die eigenen Integrationskarten
([integrationen.md](integrationen.md)).

Screenshots: Einfügen-Menü, Karte und Erwähnungen, Leiste einer ausgewählten Karte (im PR).

## Sicherheit

- Abrufe macht nur der Server, mit eigenem Bot-Namen (`DocmostBot-LinkPreview`).
- Interne Adressen (localhost, 10.x, 192.168.x, Docker-Netze …) werden **immer** abgelehnt,
  auch wenn `ALLOWED_PRIVATE_NETWORKS` gesetzt ist. Eine Vorschau für interne Seiten
  (z. B. das Minecraft-Panel im Heimnetz) gibt es also bewusst nicht; der Link bleibt ein Link.
- Höchstens 30 Abrufe pro Minute und Person; Ergebnisse werden zwischengespeichert.
- Bilder und Symbole werden nur mit `http(s)` übernommen und ohne Referrer geladen.

## Abschalten

In den Stack-Variablen (Portainer) `DISABLE_LINK_PREVIEWS=true` setzen und neu starten.
Dann bietet das Menü nur noch URL und Einbetten an. Bestehende Karten bleiben sichtbar.

## Client-App

Die Client-App (ab 0.15.0) zeigt Karten und Erwähnungen aus Server-Seiten und
`.lt4docs`-Dateien an, auch offline (Bild und Symbol nur mit Internet). Neue Vorschauen
holt nur der Server; in der App eingefügte Links bleiben normale Links.

## Technik

- Knoten `linkCard` (Block) und `linkMention` (im Text) in `packages/editor-ext/src/lib/link-preview`,
  Attribute `url`, `title`, `description`, `image`, `icon`. Keine Datenbank-Migration.
- Server: `POST /api/links/preview` (`apps/server/src/integrations/link-preview`).
- Übernommene Upstream-Commits: bb428ee3, 7650309c, 1a12d4f6, 54fffbfa.
