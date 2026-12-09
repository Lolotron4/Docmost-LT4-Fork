# Login-Drosselung und Kontosperre

Seit LT4-Docs v1.31.0. Schützt die Anmeldung gegen das Durchprobieren von
Passwörtern, ohne dass sich eine ganze Klasse im selben Netz gegenseitig aussperrt.

## Was gilt

| Grenze | Standard | Variable | Meldung |
| --- | --- | --- | --- |
| Versuche pro Minute **je IP-Adresse** (alle Konten zusammen) | 60 | `LT4_LOGIN_IP_LIMIT` | „Too many requests“, 1 Minute |
| Versuche pro Minute **je IP + Konto** | 10 | `LT4_LOGIN_ACCOUNT_LIMIT` | „Too many requests“, 1 Minute |
| Falsche Passwörter **je Konto** (egal von welcher IP), danach Sperre | 20 | `LT4_LOGIN_LOCK_ATTEMPTS` (0 = aus) | „Too many failed login attempts …“ |
| Dauer der Kontosperre | 15 Minuten | `LT4_LOGIN_LOCK_MINUTES` | |

Die ersten beiden gelten für den Passwort-Login und den LDAP-Login, die Kontosperre
für den Passwort-Login. Eine richtige Anmeldung setzt den Fehlerzähler des Kontos zurück.
Andere Formulare (Passwort vergessen, Beitrittslink, SSO, 2FA-Code) haben weiter
10 Versuche pro Minute je IP; der 2FA-Code sperrt zusätzlich nach 5 Fehlern für 15 Minuten.

Vor v1.30.1 gab es nur 10 Versuche pro Minute je IP. Kamen viele Leute über dieselbe IP
(Schulnetz), sah schnell jemand „Too many requests“.

## Einstellungen > Sicherheit > Anmeldeschutz

Für alle mit dem Rollenrecht „Einstellungen“:

- **Vorübergehend pausieren** (15 min, 1 h, 4 h, 24 h): Drosselung und Kontosperre sind aus,
  danach schalten sie sich von selbst wieder ein. „Jetzt wieder einschalten“ beendet die Pause sofort.
- **IP-Register**: alle IPs mit Anmeldeversuchen der letzten 24 Stunden, mit erfolgreichen /
  fehlgeschlagenen Versuchen, den versuchten Konten und ob die IP gerade gesperrt ist.
  „Freigeben“ hebt die Drosselung dieser IP sofort auf (Login, 2FA, Beitrittslinks, SSO),
  „Alle freigeben“ für alle.
- **Konten mit falschen Passwörtern**: Fehlerzähler je Konto, „Entsperren“ setzt ihn zurück.

Pausen und Freigaben stehen im Audit-Log. Das Register liegt nur in Redis (24 Stunden).

## Sperre sofort aufheben (ohne Oberfläche)

Alle Zähler liegen in Redis. Im Redis-Container (Name aus `CONTAINER_REDIS_NAME`):

```sh
# Drosselung (Too many requests) für alle aufheben
docker exec <redis-container> sh -c "redis-cli --scan --pattern 'throttle:*' | xargs -r redis-cli del"

# Kontosperren nach falschen Passwörtern aufheben
docker exec <redis-container> sh -c "redis-cli --scan --pattern '*lt4:login:fail:*' | xargs -r redis-cli del"

# 2FA-Sperren aufheben
docker exec <redis-container> sh -c "redis-cli --scan --pattern '*lt4:mfa:fail:*' | xargs -r redis-cli del"
```

Das löscht nur Zähler, keine Sitzungen oder Daten. Ein Neustart ist nicht nötig.

## Echte IP hinter dem Reverse-Proxy (NPM)

Der Server glaubt der Angabe `X-Forwarded-For` nur, wenn die Anfrage von einem
vertrauenswürdigen Proxy kommt. Standard: alle privaten Netze (127.x, 10.x, 172.16–31.x,
192.168.x, fc00::/7, 100.64.0.0/10). Nginx Proxy Manager hängt die echte IP hinten an,
deshalb sieht der Server pro Person die richtige IP, auch wenn jemand selbst einen
gefälschten Header mitschickt.

**Prüfen:** Einstellungen > Audit-Log zeigt bei Anmeldungen die IP. Steht dort bei allen
dieselbe `172.x.x.x`, sieht der Proxy selbst nicht die echte IP (häufig: Zugriff per
IPv6 auf einen nur über IPv4 veröffentlichten Docker-Port, oder Docker-`userland-proxy`).
Dann teilen sich alle einen Zähler. Abhilfe am Server, nicht in LT4-Docs:
in `/etc/docker/daemon.json` `"userland-proxy": false` setzen oder IPv6 für das Docker-Netz
von NPM aktivieren.

**Enger fassen:** `LT4_TRUSTED_PROXIES` nimmt eine Komma-Liste aus IPs, Netzen (CIDR)
und den Wörtern `loopback`, `linklocal`, `uniquelocal`. Beispiel, wenn NPM im Docker-Netz
`172.20.0.0/16` hängt:

```
LT4_TRUSTED_PROXIES=loopback,172.20.0.0/16
```

Dann kann auch ein Gerät im eigenen LAN (192.168.x) seine IP nicht mehr per Header
fälschen. Das Netz von NPM zeigt `docker network inspect npm-proxy-network`
(Feld `Subnet`). Ungültige Angaben werden im Log gemeldet, dann gilt der Standard.

## Passwort vergessen / Passwort setzen

- „Passwort vergessen“ schickt eine Mail. Das klappt nur mit `MAIL_DRIVER=smtp` (oder `postmark`)
  und den `SMTP_*`-Variablen in den Stack-Variablen. Ohne sie steht die Mail nur im Container-Log.
  Konten ohne E-Mail (Benutzername) bekommen keine Mail; dafür gibt es in der Mitgliederliste
  „Passwort setzen“.

## Benutzername und E-Mail (Profil > Anmeldung)

Seit v1.31.0 sind beide optional, eins muss bleiben:

- Konten mit E-Mail können unter **Profil** einen **Benutzernamen** festlegen, ändern oder entfernen
  und sich danach mit beidem anmelden.
- Konten nur mit Benutzername (Beitrittslink ohne E-Mail) können eine **E-Mail hinzufügen**
  (aktuelles Passwort nötig). Der Benutzername bleibt, Anmeldung mit beidem.
- Mit Benutzername kann man die E-Mail auch wieder **entfernen**; dann geht „Passwort vergessen“
  nicht mehr, nur ein Admin kann das Passwort setzen.
- Benutzernamen sind pro Workspace eindeutig (3–32 Zeichen: a–z, 0–9, Punkt, Bindestrich, Unterstrich).
- Der Name in der Mitgliederliste ist nur der Anzeigename, kein Benutzername.

Technisch: Konten nur mit Benutzername speichern ihn weiter als `name@benutzer.invalid`,
zusätzliche Benutzernamen liegen in der Tabelle `lt4_usernames` (Migration 20261209T090000).

**Sperre:** Unter Einstellungen > Sicherheit lässt sich „Mitglieder dürfen ihre E-Mail-Adresse
nicht entfernen“ einschalten (`settings.security.accountPolicy.preventEmailRemoval`, Standard aus).
Dann verschwindet „Entfernen“ bei der E-Mail im Profil, und der Server lehnt es ab.
Ändern der E-Mail und Benutzernamen bleiben erlaubt.
