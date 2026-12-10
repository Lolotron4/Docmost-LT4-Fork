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

### Konsole

| Befehl | Wirkung |
| --- | --- |
| `ping <Adresse oder Name>` | 4 Pakete, Statistik, Erklärung und Ablauf (ARP, Gateway, Router) |
| `tracert <Ziel>` | Router auf dem Weg (`*` wenn keine Antwort zurückkommt) |
| `ipconfig` / `ipconfig /all` | Adressen, Maske, Gateway, DNS, MAC, DHCP |
| `nslookup <Name>` | DNS-Auflösung |
| `arp -a` | Nachbarn im eigenen Netz |
| `route print` | Routingtabelle (C = direkt, S = statisch, D = Standardgateway) |
| `help`, `cls` | Hilfe, Bildschirm leeren |

Das Gerät der Konsole wählt man oben links oder durch Anklicken eines Geräts.
Mit den Pfeiltasten holt man frühere Befehle zurück.

## Erweiterte Funktionen (ab 2. Lehrjahr)

Unter Stift → **Erweiterte Funktionen** lassen sich pro Block **VLANs und IPv6**
einschalten (Standard: aus). Der Block zeigt dann „Erweitert“.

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
