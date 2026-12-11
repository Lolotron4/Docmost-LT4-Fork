<div align="center">
    <h1><b>LT4-Docs</b></h1>
    <p>
        Eigener Fork von <a href="https://github.com/docmost/docmost">Docmost</a>: kollaboratives Wiki ohne Paywall,
        mit vielen Zusatzfunktionen für Schule, Gruppenarbeit und kleine Teams.
        <br />
        <a href="docs/lt4"><strong>Anleitungen</strong></a> |
        <a href="https://github.com/Lolotron4/Docmost-LT4-Fork/releases/tag/client-latest"><strong>Client-App herunterladen</strong></a>
    </p>
    <p><b>LT4-Docs v1.34.0</b> · basiert auf Docmost v0.98.0 · Client-App v0.20.0</p>
</div>
<br />

## Was ist LT4-Docs?

LT4-Docs ist ein Wiki- und Dokumentationssystem auf Basis des freien Docmost-Kerns (AGPL-3.0).
Alle Funktionen, die bei Docmost nur in der kostenpflichtigen Enterprise-Edition stecken, sind hier
**eigenständig neu gebaut** und frei nutzbar. Es wurde **kein Enterprise-Code** von Docmost übernommen;
die `ee`-Ordner sind im Fork entfernt.

Dazu kommen eigene Funktionen, vor allem für den Einsatz in der Schule (Übungen, Abgaben, Noten),
für private Notizen und für kleine Teams wie ein Minecraft-Serverteam.

Die Versionsnummer von LT4-Docs steht in den Einstellungen unter der Docmost-Version.

## Neu in v1.34.0

- **Netzwerk-Simulator** (Lernfeld 5): PCs, Server, Switches, Router, Access Points und Internet verkabeln, IP-Adressen, Subnetzmasken, Gateway, DNS, DHCP und Routen einstellen, mit `ping`, `tracert`, `ipconfig` und `nslookup` in der Konsole testen – mit animierten Paketen und Erklärung, warum etwas nicht klappt. Ping Schritt für Schritt mit Frames, ARP und Switch-Tabellen. Aufgaben: Subnetting (auch mit Zufallszahlen je Person), VLSM, „Erreichbarkeit herstellen“ und „Ping vorhersagen“ (auch für TCP-Ports). NAT, Portweiterleitung und Dienste mit `curl`/`telnet`. Erweitert (ab 2. Lehrjahr): VLANs, Router-on-a-Stick, IPv6 mit SLAAC und Firewall-Regeln ([Anleitung](docs/lt4/netzwerk-simulator.md))

## Neu in v1.33.0

- **Seitenzugriff für Rollen und @everyone**: Seiten mit eigenen Rechten lassen sich jetzt auch Rollen (inkl. Gruppen-Rollen) und @everyone geben, mit „Kann lesen“ oder „Kann bearbeiten“ ([Anleitung](docs/lt4/seitenzugriff.md))

## Neu in v1.32.0

- **Schaltungssimulator** (Lernfeld 2): Stromkreise zusammenklicken und live simulieren – Spannungsquellen, Widerstände, Lampen, Schalter, LEDs, Kondensatoren, Spulen, Messgeräte, mit sichtbarem Stromfluss; Logikgatter und 74xx-Bausteine; eigene Schaltungen als Baustein speichern; Aufgaben mit Messwerten und Wahrheitstabellen ([Anleitung](docs/lt4/schaltungssimulator.md))

## Neu in v1.30.0

- **Weitere Sprachen im Code-Block**: HTML/CSS mit Live-Vorschau, Blockprogrammierung wie in Scratch (mit Figur auf einer Bühne), C, C++ und Rust (experimentell) – alles läuft im Browser, auch mit Tests und Abgabe ([Anleitung](docs/lt4/code-sprachen.md))

## Neu in v1.29.0

- **Programmieraufgaben**: Python-/JavaScript-Aufgaben mit Tests (auch versteckten), Musterlösung, Abgabe, automatischer Prüfung und Punkten in der Notenübersicht ([Anleitung](docs/lt4/programmieraufgaben.md))

## Neu in v1.28.0

- **Prüfungsmodus**: Seite mit Zeitlimit, Warteseite, automatischer Abgabe und gesperrten Lösungen ([Anleitung](docs/lt4/pruefungsmodus.md))
- **Mindmap**: gemeinsam live Ideen sammeln, auch in der Client-App ([Anleitung](docs/lt4/mindmap.md))
- **Chemie und Physik**: Reaktionsgleichungen ausgleichen, Moleküle, Physik-Formeln mit Einheiten, Periodensystem ([Anleitung](docs/lt4/chemie-physik.md))
- **Vorlesen und Sprachaufnahme**: Seiten vorlesen lassen, mündliche Antworten aufnehmen und bewerten ([Anleitung](docs/lt4/vorlesen-sprachaufnahme.md))
- **Sitzplan und Anwesenheit** mit Zufallsgruppen ([Anleitung](docs/lt4/sitzplan-anwesenheit.md))
- **Push-Benachrichtigungen** im Browser und in der Client-App ([Anleitung](docs/lt4/push.md))

## Funktionen

### Aus dem Docmost-Kern
Echtzeit-Zusammenarbeit, Bereiche, Gruppen, Kommentare, Seitenverlauf, Suche, Dateianhänge,
Diagramme (Draw.io, Excalidraw, Mermaid), Einbettungen und Übersetzungen.

### Früher Enterprise, in LT4 frei
- **Berechtigungen pro Seite** (Seiten nur für bestimmte Personen, Gruppen, Rollen oder @everyone, [Anleitung](docs/lt4/seitenzugriff.md))
- **Zwei-Faktor-Anmeldung** (TOTP, Backup-Codes, Geräte verwalten, 2FA-Pflicht)
- **SSO** per OIDC (Discord, Google, Microsoft, eigene Anbieter), **LDAP-Login** und **SCIM 2.0** ([Anleitung](docs/lt4/scim.md))
- **Bases**: Datenbanken mit Tabelle, **Kanban** und **Kalender** (mit Uhrzeiten), Formel-Spalte, auch eingebettet in Seiten
- **Stundenplan und Dienstplan**: Wochenplan-Ansicht der Bases (Tage × Stunden oder Schichten), mit Vorlagen `/stundenplan` und `/dienstplan` ([Anleitung](docs/lt4/stundenplan.md))
- **Zeitleiste (Projektplan)**: Bases-Ansicht mit Balken, Meilensteinen, Abhängigkeiten, Gruppen und Zoom, Vorlage `/zeitleiste` ([Anleitung](docs/lt4/zeitleiste.md))
- **KI-Schreibassistent** (Claude, ChatGPT, Gemini) mit Freigabe für Gruppen/Personen
- **MCP-Schnittstelle** für KI-Werkzeuge ([Anleitung](docs/lt4/mcp.md)) und **API-Schlüssel**
- **Vorlagen** mit Variablen, **persönliche Bereiche**, **Bereich sperren** (Teilen/Export)
- **Ankündigungen** als Banner
- **Export** als Word (.docx), PDF über den Browser-Druck, **Import** aus Word, PDF und Confluence ([Anleitung](docs/lt4/confluence-import.md))
- **Seitenprüfung** (Seiten verifizieren), **Lesebestätigung**, **Audit-Log**, **Sicherheitseinstellungen**
- **Anhangsuche** (Inhalte von Anhängen durchsuchen)
- **Integrationen**: Vorschaukarten für GitHub und GitLab, auch ohne OAuth-App für öffentliche Repos ([Anleitung](docs/lt4/integrationen.md))
- **Link-Vorschauen**: eingefügte Links als Karte (Titel, Beschreibung, Bild) oder Erwähnung im Text ([Anleitung](docs/lt4/link-vorschau.md))

### Eigene LT4-Funktionen
- **Konten ohne E-Mail**: Beitrittslinks mit Registrierungscode, Anmeldung mit Benutzername, automatische Gruppenzuordnung
- **Eigene Rollen** mit Rangfolge und Einzelrechten, auch als Gruppen-Rollen ([Anleitung](docs/lt4/rollen.md))
- **Sicherungen aus der Oberfläche** mit Zeitplan und Wiederherstellung ([Anleitung](docs/lt4/sicherungen.md))
- **Webhooks** für Discord und eigene Dienste mit HMAC-Signatur ([Anleitung](docs/lt4/webhooks.md))
- **Gastlinks**: öffentliche Links mit Ablaufdatum und Passwort ([Anleitung](docs/lt4/gastlinks.md))
- **Aufgaben** mit Zuweisung und Fälligkeit ([Anleitung](docs/lt4/aufgaben.md)) und **Abgaben** für Gruppenarbeit mit Frist und Sperre ([Anleitung](docs/lt4/abgaben.md))
- **Seitenstatistik** und Liste veralteter Seiten ([Anleitung](docs/lt4/seitenstatistik.md))
- **Themes** und freier Farbwähler im Editor
- **Offline-Lesen und App-Installation (PWA)** ([Anleitung](docs/lt4/offline-pwa.md))
- **Push-Benachrichtigungen** im Browser, als installierte App und in der Client-App (Windows, macOS, Linux, Android): Aufgaben, Feedback, Erwähnungen usw. kommen auch bei geschlossenem Tab an, mit Auswahl pro Person, Ruhezeiten und Sperrbildschirm-Schutz ([Anleitung](docs/lt4/push.md))
- **Präsentationsmodus live**: Seite als Folien zeigen, Umfragen und Timer laufen mit, Lehrkraft präsentiert und alle folgen auf ihren Geräten, inkl. Laserpointer ([Anleitung](docs/lt4/praesentation.md))
- **Vorlesen**: ganze Seite oder markierten Text von der Sprachausgabe des Browsers vorlesen lassen, mit Mitlese-Markierung, Geschwindigkeit und Stimmenwahl ([Anleitung](docs/lt4/vorlesen-sprachaufnahme.md))
- **Minecraft-Server-Status** als Block: zeigt live, ob ein Java- oder Bedrock-Server läuft, wer spielt, MOTD und Version, auch auf öffentlichen Links ([Anleitung](docs/lt4/minecraft-status.md))

### Lern- und Übungsblöcke für den Unterricht
Alle Blöcke lassen sich über das `/`-Menü einfügen. Antworten können pro Person, pro Gruppe, gemeinsam
oder gar nicht gespeichert werden; Schreibberechtigte sehen eine Ergebnisübersicht.

| Block | Wofür | Anleitung |
| --- | --- | --- |
| Lückentext | Texte mit Lücken und Wortliste | [lueckentext.md](docs/lt4/lueckentext.md) |
| Auswahlfragen | Single und Multiple Choice | [auswahlfragen.md](docs/lt4/auswahlfragen.md) |
| Zuordnen | Paare und Reihenfolgen per Drag & Drop | [zuordnen.md](docs/lt4/zuordnen.md) |
| Freitext | Offene Antworten mit Feedback und Punkten | [freitext.md](docs/lt4/freitext.md) |
| Sprachaufnahme | Mündliche Antworten (z. B. Aussprache, Vortrag) direkt im Browser aufnehmen und abgeben; Text zum Nachsprechen mit Vorlesen; Lehrkraft hört an, gibt Feedback und Punkte | [vorlesen-sprachaufnahme.md](docs/lt4/vorlesen-sprachaufnahme.md) |
| Peer-Feedback | Lernende bewerten Freitext-Antworten gegenseitig nach Kriterien, auf Wunsch anonym; die Lehrkraft verteilt und sieht alles | [peer-feedback.md](docs/lt4/peer-feedback.md) |
| Lernkarten | Karteikarten mit Wiederholung nach Lernstand | [lernkarten.md](docs/lt4/lernkarten.md) |
| Umfragen | Abstimmungen und Terminumfragen, auf Wunsch anonym | [umfragen.md](docs/lt4/umfragen.md) |
| Timer | Gemeinsamer Countdown für Arbeitsphasen | [timer.md](docs/lt4/timer.md) |
| Funktionen zeichnen | Funktionsplotter mit Schiebereglern, besonderen Punkten, Wertetabelle und Aufgabe „Funktionsterm bestimmen“ | [funktionen.md](docs/lt4/funktionen.md) |
| Geometrie | Konstruieren wie mit Zirkel und Lineal: Punkte, Strecken, Kreise, Vielecke, Winkel, Senkrechte, Spiegelungen; Punkte ziehen, Schritt-für-Schritt-Wiedergabe | [geometrie.md](docs/lt4/geometrie.md) |
| Code ausführen | Python (auch mit numpy und matplotlib), JavaScript, HTML/CSS, Blöcke (wie Scratch), C, C++ und Rust direkt im Browser, mit eigener Kopie für Schülerinnen und Schüler, Eingaben, Fehlerhinweisen und Aufgabe „erwartete Ausgabe“ | [code-ausfuehren.md](docs/lt4/code-ausfuehren.md), [code-sprachen.md](docs/lt4/code-sprachen.md) |
| Programmieraufgaben | Code-Block mit Testfällen (Eingaben, erwartete Ausgabe, Prüfcode), versteckten Tests, Musterlösung, Abgabe pro Person/Gruppe, „Alle prüfen“, Feedback und Punkten in der Notenübersicht | [programmieraufgaben.md](docs/lt4/programmieraufgaben.md) |
| Rechenaufgaben | Feste Aufgaben oder Zufallszahlen (jede Person eigene Zahlen), automatische Prüfung | [rechenaufgaben.md](docs/lt4/rechenaufgaben.md) |
| Schaltungssimulator | Stromkreise und Logikschaltungen live simulieren (Stromfluss, Messgeräte, 74xx-Bausteine, eigene Bausteine als Bibliothek), Aufgaben „Größe berechnen“, „Ausgang bestimmen“ und Wahrheitstabelle | [schaltungssimulator.md](docs/lt4/schaltungssimulator.md) |
| Netzwerk-Simulator | Netze aufbauen und konfigurieren (IPv4, DHCP, DNS, Routing), Konsole mit ping/tracert, Aufgaben zu Subnetting und Erreichbarkeit; erweitert mit VLANs und IPv6 | [netzwerk-simulator.md](docs/lt4/netzwerk-simulator.md) |
| Reaktionsgleichung | Gleichungen schön gesetzt, Atombilanz, automatisches Ausgleichen, molare Massen, Stoffmengen-Rechner und Aufgabe „Koeffizienten eintragen“ | [chemie-physik.md](docs/lt4/chemie-physik.md) |
| Molekül | Strukturformel aus Stoffliste, Name (PubChem) oder SMILES, mit Summenformel und molarer Masse; Aufgabe „Name“ oder „Summenformel“ | [chemie-physik.md](docs/lt4/chemie-physik.md) |
| Physik-Formel | Formelrechner mit Einheiten (jede Größe gesucht), Einheitenrechner, über 20 Formelvorlagen, Aufgaben mit Toleranz | [chemie-physik.md](docs/lt4/chemie-physik.md) |
| Periodensystem | Interaktiv mit Färbung nach Gruppen, Zustand oder Elektronegativität, Elektronenkonfiguration und Schalenmodell | [chemie-physik.md](docs/lt4/chemie-physik.md) |
| Sitzplan & Anwesenheit | Sitzplan zum Ziehen, Anwesenheit pro Tag mit Auswertung und CSV, Zufallsgruppen und „zufällige Person“ | [sitzplan-anwesenheit.md](docs/lt4/sitzplan-anwesenheit.md) |
| Whiteboard | Gemeinsames Live-Zeichnen | [whiteboard.md](docs/lt4/whiteboard.md) |
| Mindmap | Gemeinsam live Ideen sammeln: Punkte per Tastatur oder Ziehen anlegen und ordnen, Farben, Einklappen, drei Anordnungen, Gliederung einfügen, Export als PNG/SVG | [mindmap.md](docs/lt4/mindmap.md) |

**Lernpfade** schalten die Unterseiten einer Seite nacheinander frei: der nächste Schritt öffnet sich erst,
wenn die Aufgaben davor geschafft sind (Mindestpunktzahl, alles bearbeitet oder „Erledigt“), mit Fortschritt
für die Lehrkraft und Freischalten von Hand ([Anleitung](docs/lt4/lernpfade.md)).

Der **Prüfungsmodus** schaltet eine Seite für eine feste Zeit frei: Warteseite vor dem Start, Restzeit-Anzeige,
automatische Abgabe nach Ablauf, Lösungen und andere Seiten während der Prüfung gesperrt, Zusatzzeit pro Person
und Ergebnisse erst nach Freigabe ([Anleitung](docs/lt4/pruefungsmodus.md)).

Die **Notenübersicht** sammelt die Punkte aller Aufgabenblöcke eines Bereichs pro Person oder Gruppe,
mit Notenschlüssel und CSV-Export ([Anleitung](docs/lt4/notenuebersicht.md)).

## Client-App (Windows, Linux, macOS, Android)

Die LT4-Docs Client-App (Tauri 2) funktioniert **komplett ohne Internet und ohne Konto** als lokales
Notizbuch, mit App-Sperre per Muster, PIN oder Passwort. Seiten lassen sich als `.lt4docs`
(verlustfrei), Markdown, Word, PDF und Excel exportieren und auf einen LT4-Server hochladen.

- Download ohne Login: [Releases › client-latest](https://github.com/Lolotron4/Docmost-LT4-Fork/releases/tag/client-latest)
- Anleitung: [docs/lt4/client-app.md](docs/lt4/client-app.md), Dateiformat: [docs/lt4/lt4docs-format.md](docs/lt4/lt4docs-format.md)

## Installation (Docker)

Am einfachsten mit dem fertigen Image aus der GitHub Container Registry und
[`docker-compose.lt4.yml`](docker-compose.lt4.yml), z. B. als Git-Stack in Portainer:

1. Stack aus diesem Repository anlegen, Compose-Pfad `docker-compose.lt4.yml`.
2. Mindestens diese Variablen setzen: `APP_SECRET` (min. 32 Zeichen), `DB_PASSWORD` (nur Buchstaben und Ziffern),
   `APP_URL` und `DATA_DIR`. Alle weiteren Variablen sind oben in der Compose-Datei erklärt.
3. Starten. Das Image `ghcr.io/lolotron4/lt4-docs_a_docmost-fork:main` wird geladen, nicht auf dem Server gebaut.

LT4-Docs erwartet einen Reverse-Proxy (z. B. Nginx Proxy Manager) im externen Netz `PROXY_NETWORK`.
Details, Test-Images für Branches und Bauen auf dem eigenen Server: [docs/lt4/schnelles-deployment.md](docs/lt4/schnelles-deployment.md).

Für die Entwicklung gilt die [Docmost-Entwicklungsdokumentation](https://docmost.com/docs/self-hosting/development).
Eigener LT4-Code liegt in `apps/server/src/lt4`, `apps/client/src/lt4`, `apps/client-app` und `packages/editor-ext`.

## Lizenz

LT4-Docs steht wie der Docmost-Kern unter der [AGPL-3.0](LICENSE). Alle LT4-Erweiterungen sind
eigenständige Implementierungen und enthalten keinen Code aus der Docmost Enterprise Edition.

## Danke

An das [Docmost-Team](https://github.com/docmost/docmost) für den freien Kern, auf dem dieses Projekt aufbaut.
