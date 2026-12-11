# Netzwerk-Simulator (Lernfeld 5)

Seit LT4-Docs v1.34.0 (Client-App 0.20.0) gibt es den Block **Netzwerk-Simulator**.
Man baut darin ein Netz aus PCs, Laptops, Smartphones, Servern, Druckern,
Switches, Access Points, Routern und „Internet“ auf, stellt Adressen ein und
testet mit `ping` und `tracert` in einer Konsole. Pakete laufen animiert über die
Leitungen; klappt etwas nicht, steht in der Konsole, **warum** (z. B. „Gateway
liegt nicht im eigenen Netz“ oder „die Antwort kommt nicht zurück“).

Einfügen: `/netzwerk` im Editor oder Symbolleiste → Weitere → Netzwerk-Simulator.
Der Block startet mit dem Beispiel „Kleines LAN“; weitere Beispiele stehen unter
**Beispiele** (Zwei Netze mit Router, Heimnetz mit DHCP/WLAN/Internet, VLANs,
IPv6, Leer).

## Netz aufbauen (Bearbeiten-Modus)

- **Gerät hinzufügen:** Symbol aus der Werkzeugleiste an die gewünschte Stelle im
  Netzplan ziehen, oder anklicken (dann wird es automatisch platziert).
- **Verschieben:** Gerät ziehen (Raster 10 px).
- **Kabel:** Kabel-Werkzeug (oder Taste `K`), dann zwei Geräte anklicken. Der
  nächste freie Port wird genommen; Router bekommen bei Bedarf eine weitere
  Schnittstelle. Laptop/Smartphone ↔ Access Point wird eine WLAN-Verbindung
  (gestrichelt). Smartphones gehen nur per WLAN.
- **Löschen:** Gerät oder Leitung anklicken, `Entf`. **Rückgängig:** `Strg+Z`,
  **Wiederholen:** `Strg+Y`.
- **Einstellungen:** Gerät anklicken; rechts bzw. darunter erscheinen die Felder.
- **Vollbild:** Symbol oben rechts im Block; `Esc` beendet das Vollbild.

| Gerät | Einstellungen |
| --- | --- |
| PC, Laptop, Smartphone, Server, Drucker | IP-Adresse, Subnetzmaske (`255.255.255.0` oder `/24`), Standardgateway, DNS-Server; statisch oder per DHCP |
| Server, Internet | zusätzlich DHCP-Server (Bereich, Maske, Gateway, DNS) und DNS-Server mit Einträgen (Name → Adresse) |
| Router | mehrere Schnittstellen mit Adressen, statische Routen (Netz, Präfix, Next Hop; Standardroute `0.0.0.0/0`), DHCP-Server |
| Switch | 4/8/16/24 Ports (keine IP) |
| Access Point | SSID; verbindet WLAN-Geräte mit dem Netz an seinem LAN-Anschluss |

Gibt es Auffälligkeiten (doppelte IP, Netz- oder Broadcastadresse als Host,
Gateway außerhalb des eigenen Netzes, mehrere DHCP-Server), sind die Geräte
orange umrandet und die Hinweise stehen im Seitenfeld.

## Was simuliert wird

- **Broadcast-Domänen:** alles, was über Switches/Access Points verbunden ist, ist ein Netz.
- **ARP:** der nächste Hop muss im selben Netz antworten, sonst „Zeitüberschreitung“.
- **Routing:** direkt verbundene Netze, statische Routen (längster Präfix), Standardgateway der Endgeräte. Endgeräte leiten nichts weiter.
- **Ping prüft Hin- und Rückweg.** Fehlt beim Ziel das Gateway oder beim Router die Rückroute, kommt die Anfrage an, die Antwort aber nicht.
- **DHCP:** Server vergibt Adressen im Netz seiner Schnittstelle; ohne Antwort bekommt ein Windows-Gerät eine **APIPA-Adresse** (169.254.x.x).
- **DNS:** Namen werden über den eingetragenen DNS-Server aufgelöst (der dafür erreichbar sein muss).
- **NAT und Portweiterleitung:** siehe unten.
- **Dienste:** Server, Drucker und Internet haben offene TCP-Ports (Server 80/443, Drucker 631/9100). `curl` und `telnet` brauchen einen offenen Port, sonst „Verbindung abgelehnt“.

### Konsole

| Befehl | Wirkung |
| --- | --- |
| `ping <Adresse oder Name>` | 4 Pakete, Statistik, Erklärung und Ablauf (ARP, Gateway, Router) |
| `tracert <Ziel>` | Router auf dem Weg (`*` wenn keine Antwort zurückkommt) |
| `ipconfig` / `ipconfig /all` | Adressen, Maske, Gateway, DNS, MAC, DHCP |
| `nslookup <Name>` | DNS-Auflösung |
| `curl http://<Ziel>[:Port]` | Webseite abrufen (Port 80, `https://` = 443) |
| `telnet <Ziel> <Port>` | TCP-Verbindung zu einem Dienst prüfen |
| `tnc <Ziel> -Port <Port>` | wie `Test-NetConnection` in PowerShell |
| `arp -a` | Nachbarn im eigenen Netz |
| `route print` | Routingtabelle (C = direkt, S = statisch, D = Standardgateway) |
| `help`, `cls` | Hilfe, Bildschirm leeren |

Das Gerät der Konsole wählt man oben links oder durch Anklicken eines Geräts.
Mit den Pfeiltasten holt man frühere Befehle zurück.

### Schritt für Schritt

Der Knopf **Schritt für Schritt** rechts in der Konsole schaltet den Schrittmodus
ein. Ein `ping` läuft dann nicht durch, sondern wird unter dem Netzplan in
einzelne Schritte zerlegt (◀ ▶ oder „Abspielen“):

1. **Routing-Entscheidung** des Absenders (eigenes Netz oder Standardgateway)
2. **ARP-Anfrage** als Broadcast (`FF-FF-FF-FF-FF-FF`) und **ARP-Antwort** – bei IPv6
   Neighbor Solicitation/Advertisement (NDP)
3. **Ethernet-Frame** mit Ziel-/Quell-MAC, VLAN-Tag, Quell-/Ziel-IP, TTL und Inhalt
   (ICMP Echo-Request/Reply)
4. **Router**: packt aus, TTL − 1, neuer Frame mit neuen MAC-Adressen
5. Ankunft und der Rückweg mit der Antwort

Bei jedem Schritt zeigt der Simulator, was die Switches tun (MAC-Adresse lernen,
gezielt weiterleiten oder fluten) und den aktuellen Stand der
**MAC-Adresstabellen** und **ARP-Caches**. ARP-Pakete sind orange, Antworten grün,
das aktive Gerät ist gelb umrandet. Klappt der Ping nicht, endet die Folge mit dem
Grund.

## NAT, Portweiterleitung und Dienste

Am Router stellt man pro Schnittstelle **NAT** ein: „Innen (privates Netz)“ oder
„Außen (Internet)“. Pakete von innen nach außen bekommen die äußere Adresse des
Routers als Absender (PAT, Eintrag in der NAT-Tabelle), die Antwort wird
zurückübersetzt. Deshalb braucht der Provider keine Route zum privaten Netz – ohne
NAT kommt die Antwort nicht zurück. Von außen sind private Adressen nicht
erreichbar.

**Portweiterleitung** (erscheint, sobald eine Schnittstelle „Außen“ ist): z. B.
`TCP 8080 → 192.168.178.10:80`. Dann klappt aus dem Internet
`curl http://203.0.113.2:8080` und landet beim NAS auf Port 80.

**Dienste** stehen bei Endgeräten als Portliste („80, 443“). Leer = keine Dienste.
Das Beispiel „Heimnetz“ enthält NAT, eine Portweiterleitung und ein NAS. Im
Schrittmodus sieht man, wie sich die Absenderadresse am Router ändert.

## Erweiterte Funktionen (ab 2. Lehrjahr)

Unter Stift → **Erweiterte Funktionen** lassen sich pro Block **VLANs, IPv6 und
Firewall** einschalten (Standard: aus). Der Block zeigt dann „Erweitert“.

- **Firewall (ACL) am Router:** Regeln mit erlauben/verbieten, Protokoll (alle,
  ICMP, TCP, UDP), Port, Quelle und Ziel (Netz wie `192.168.10.0/24`, Adresse oder
  leer). Die erste passende Regel gilt, ohne Treffer darf das Paket durch.
  Antworten auf erlaubte Verbindungen kommen immer zurück (zustandsbehaftet).
  Beispiel „nur HTTPS ins Internet“: erlauben TCP 443, erlauben UDP 53 (DNS),
  verbieten alle. Die Konsole nennt die blockierende Regel.

- **VLANs:** Switch-Ports bekommen eine Access-VLAN-ID oder `T` (Trunk, alle
  VLANs getaggt, natives VLAN 1). Trunk-Leitungen sind lila.
- **Router-on-a-Stick:** am Router „Subschnittstelle (VLAN)“ hinzufügen, z. B.
  `G0/0.10` mit VLAN 10 und eigener Adresse.
- **IPv6:** statische Adressen mit Präfix, **SLAAC** (Präfix vom Router, Interface-ID
  per EUI-64), IPv6-Gateway, IPv6-Routen am Router, `ping -6`. DNS-Einträge dürfen
  IPv6-Adressen enthalten.

## Aufgaben

Stift → **Aufgabenmodus**. Aufgabentypen:

| Typ | Lesende … | Bewertung |
| --- | --- | --- |
| Subnetting | tragen Netzadresse, Broadcast, Maske, Präfix, Wildcard, Anzahl Hosts, erste/letzte Host-Adresse ein – zu einer festen Adresse (`172.16.5.130/25`) oder zu einem Gerät (dann auch IP, Gateway, DNS, z. B. „Welche Adresse bekommt der Laptop per DHCP?“). Erweitert: IPv6 kürzen, ausschreiben, Präfix | Vergleich (Maske in beiden Schreibweisen) |
| Erreichbarkeit herstellen | stellen die markierten Geräte (✎) selbst ein, bis der Ping klappt | Simulation mit ihren Einstellungen – jede funktionierende Lösung zählt |
| Ping vorhersagen | sagen ja/nein, ob ein Ping klappt | Simulation des Netzes der Lehrkraft |

Bei „Erreichbarkeit herstellen“ und „Ping vorhersagen“ kann man einen **TCP-Port**
eintragen. Dann zählt statt des Pings die Verbindung zu dem Dienst, z. B. „Klappt
eine Verbindung von PC1 zum Webserver auf Port 80?“ oder „Richte die
Portweiterleitung ein, damit das Internet das NAS auf Port 8080 erreicht“.
Lesende können NAT, Portweiterleitung, Firewall-Regeln und Dienste ihrer
freigegebenen Geräte selbst einstellen.
| Netz aufteilen (VLSM) | teilen ein Netz für mehrere Hostanzahlen auf und tragen jedes Teilnetz als `Netz/Präfix` ein | jede gültige Aufteilung zählt: richtiges Präfix, Netzadresse, im Ausgangsnetz, keine Überlappung |

**Zufallszahlen:** Bei Subnetting kann man statt einer festen Adresse
**Zufallsadresse (je Person)** wählen, mit Präfix-Bereich (z. B. /24 bis /28).
Aufgaben mit demselben Buchstaben (A–E) nutzen dieselbe Adresse, so fragt man
Netz, Broadcast und Hosts zur selben Zufallsadresse. Bei VLSM bleiben Netz und/oder
Hostanzahlen leer, dann wählt der Simulator sie zufällig (Anzahl Teilnetze
einstellbar). Jede Person (bzw. Gruppe) bekommt eigene Zahlen, mit **Neue Zahlen**
gibt es neue. Bewertet wird auf dem Server mit denselben Zahlen.

**Geräte, die Lesende selbst einstellen:** im Aufgabendialog pro Gerät
„Leer (Lesende tragen ein)“ – deine Einstellungen sind dann die Musterlösung – oder
„Vorausgefüllt (Fehler finden)“ für Fehlersuche-Aufgaben (ein absichtlich falsch
eingestelltes Netz reparieren). Lesende bekommen eine eigene Kopie, das Netz der
Seite ändert sich nicht.

Speicherart, „Prüfen“, „Lösung zeigen“, Ergebnisübersicht (Diagramm-Symbol),
**Notenübersicht** und **Prüfungsmodus** funktionieren wie bei den anderen
Aufgabenblöcken. Im Prüfungsmodus werden die Musterlösungen leerer Geräte aus dem
Block entfernt, und bei „Ping vorhersagen“ ist die Konsole aus.

Tipp: Bei „Ping vorhersagen“ könnten Lesende die Antwort mit der Konsole
ausprobieren. Dafür unter **Darstellung** „Lesende dürfen die Konsole benutzen“
ausschalten. „Lesende dürfen Geräte-Einstellungen ansehen“ blendet die
Konfiguration fremder Geräte aus.

## Technik

- Knoten `network` (`networkId`) in `packages/editor-ext/src/lib/network`:
  `network-model.ts` (Geräte, Links, IPv4/IPv6), `network-sim.ts` (Segmente mit
  VLANs, DHCP/APIPA, SLAAC, Routing, ARP/NDP, Ping, Traceroute, DNS),
  `network-task.ts` (Aufgaben, Bewertung), `network-examples.ts`.
- Ansicht `apps/client/src/lt4/network` (auch von der Client-App genutzt).
- Antworten über `/api/cloze/*` (Tabelle `lt4_cloze_answers`), keine Migration.
  Eigene Geräteeinstellungen der Lesenden stehen kompakt in den Antworten
  (Schlüssel `c.`/`r.`/`s.`/`h.`/`n.<Geräte-ID>`); der Server wertet nur Geräte aus,
  die die Lehrkraft freigegeben hat.
- In der Client-App bleiben Antworten auf dem Gerät.
- Tests: `apps/server/src/lt4/network/network.spec.ts`.

Grenzen: keine ACLs/Firewall, kein NAT, kein Spanning Tree (Schleifen zwischen
Switches werden nicht erkannt), DHCP nur im eigenen Netz (kein Relay), kein
DHCPv6. Zeiten in Ping/Traceroute sind nicht echt.
