# Minecraft-Server-Status

Der Block **Minecraft-Server-Status** zeigt live auf einer Seite, ob ein Minecraft-Server läuft:

- **Online/Offline** mit Ping in Millisekunden
- **Spielende**: Anzahl von Höchstzahl, dazu die **Namen** der Leute online (soweit der Server sie verrät)
- **Servernachricht (MOTD)** mit den Minecraft-Farben
- **Version** und das **Server-Symbol**
- **Adresse mit Kopier-Knopf**, damit neue Leute schnell beitreten können

Java Edition und Bedrock Edition werden unterstützt.

## Einfügen

1. Auf einer Seite `/minecraft` tippen und **Minecraft-Server-Status** wählen.
2. Edition (Java oder Bedrock) und **Serveradresse** eintragen, z. B. `play.example.de` oder `1.2.3.4:25566`.
   - Ohne Port nimmt Java `25565` und beachtet auch SRV-Einträge (`_minecraft._tcp.…`), Bedrock nimmt `19132`.
3. Mit **Verbindung testen** sofort prüfen, dann **Speichern**.

Über den Stift lassen sich später Titel, Adresse und die Anzeige ändern:

| Einstellung | Wirkung |
| --- | --- |
| Servernachricht (MOTD) | Zeigt die Nachricht aus der Serverliste |
| Spieleranzahl | Zeigt „3 von 20 Spielenden“ mit Balken |
| Namen der Spielenden online | Namen als Liste; Java-Server schicken höchstens 12, Bedrock gar keine |
| Version | Zeigt die Serverversion neben der Edition |
| Adresse mit Kopier-Knopf | Zeigt die Adresse unten im Block |
| Automatisch aktualisieren | alle 30 s, 1, 2 oder 5 Minuten, oder nur per Knopf |

Mit dem Pfeil-Knopf oben rechts kann jede Person sofort neu prüfen.

## Wie die Abfrage funktioniert

- Der **LT4-Server** fragt den Minecraft-Server ab (Server List Ping), nicht der Browser.
  Die Leute auf der Seite sehen also nie die IP des Minecraft-Servers, wenn die Adresse ausgeblendet ist.
- Ergebnisse werden **30 Sekunden** zwischengespeichert (offline 15 Sekunden). Auch wenn eine ganze
  Klasse die Seite offen hat, bekommt der Minecraft-Server höchstens eine Anfrage je halbe Minute.
- Automatisch aktualisiert wird nur, solange der Tab sichtbar ist.
- Auf **öffentlichen Links** (Teilen) funktioniert der Block auch ohne Anmeldung. Dort nennt der Browser nur
  Seite und Block, die Adresse liest der Server aus der gespeicherten Seite. Ablauf und Passwort des Links
  gelten auch hier.
- Gespeichert wird nur die Adresse und die Anzeige, kein Status. Im Word-Export steht der Block als Zeile mit
  Adresse.

## Server im eigenen Netz

Zum Schutz fragt der LT4-Server standardmäßig **keine privaten Adressen** ab (z. B. `192.168.x.x`, `10.x.x.x`,
`127.0.0.1`, Docker-Containernamen). Sonst könnte man über den Block das interne Netz abtasten.

Läuft der Minecraft-Server im selben Netz oder auf demselben Docker-Host, in den Stack-Variablen setzen:

```
LT4_MINECRAFT_ALLOW_PRIVATE=true
```

und den Stack neu starten. Danach gehen auch Adressen wie `minecraft:25565` (Containername im gleichen
Docker-Netz) oder `192.168.178.20`. Zeigt die öffentliche Domain des Minecraft-Servers auf eine öffentliche IP,
ist die Einstellung nicht nötig.

## In der Client-App

Die LT4-Docs-App fragt den Minecraft-Server **direkt vom Gerät** ab, ganz ohne LT4-Server und auch im
eigenen Netz. SRV-Einträge wertet die App nicht aus: nutzt der Server einen SRV-Eintrag, den Port in der
Adresse mit angeben.

## Fehlermeldungen

| Meldung | Ursache |
| --- | --- |
| Der Server ist nicht erreichbar. | Server aus, falscher Port oder Firewall |
| Der Server hat nicht rechtzeitig geantwortet. | Keine Antwort in 5 Sekunden (bei Bedrock oft falscher Port oder UDP gesperrt) |
| Die Serveradresse wurde nicht gefunden. | Domain existiert nicht oder Tippfehler |
| Die Adresse liegt in einem privaten Netz … | Siehe „Server im eigenen Netz“ |
| Da antwortet etwas, aber kein Minecraft-Server. | Falscher Port, z. B. ein Webserver |
| Zu viele Abfragen. | Mehr als 30 neue Abfragen pro Minute von einer Person |

## Technik

- Knoten `minecraftStatus` in `packages/editor-ext/src/lib/minecraft-status` (Attribute `host`, `port`,
  `edition`, Anzeige-Schalter, `refreshSec`), gemeinsame Auswertung in `minecraft-status-utils.ts`.
- Server: `apps/server/src/lt4/minecraft` mit `POST /api/minecraft/status` (angemeldet) und
  `POST /api/minecraft/share-status` (öffentliche Links). Ping ohne Zusatzpakete (`node:net`, `node:dgram`).
- Ansicht: `apps/client/src/lt4/minecraft-status` (auch von der App genutzt), App-Abfrage in
  `apps/client-app/src-tauri/src/minecraft.rs`.
- Keine Datenbank-Migration.
