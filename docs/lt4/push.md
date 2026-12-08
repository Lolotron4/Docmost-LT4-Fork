# Push-Benachrichtigungen

Seit LT4-Docs v1.28.0 (Client-App 0.16.0) kommen Benachrichtigungen auch an, wenn LT4-Docs
gerade nicht offen ist: im Browser, als installierte App (PWA) auf dem Handy und in der
LT4-Docs Client-App für Windows, macOS, Linux und Android.

Gesendet wird alles, was auch in der **Glocke** erscheint, zum Beispiel:

- Erwähnungen in Seiten und Kommentaren, neue und erledigte Kommentare
- Aufgaben (zugewiesen, heute/morgen fällig, überfällig)
- Feedback und Bewertungen (Freitext, Peer-Feedback)
- Lesebestätigungen, Seitenzugriff, Seitenprüfungen
- Systemmeldungen (z. B. Import einer Datenbank fertig)

Neue Benachrichtigungsarten späterer Versionen landen automatisch unter „Sonstiges“.

## Einschalten im Browser

1. **Einstellungen › Einstellungen** öffnen und nach unten zu **Push-Benachrichtigungen** scrollen.
2. Den Schalter **Dieses Gerät** einschalten und die Nachfrage des Browsers mit „Erlauben“ beantworten.
3. Mit **Test senden** prüfen, ob es klappt.

Das gilt pro Browser und Gerät. Alle eingerichteten Geräte stehen in der Liste darunter und lassen
sich dort einzeln entfernen.

| Gerät | Was nötig ist |
| --- | --- |
| Windows, macOS, Linux (Chrome, Edge, Firefox) | Nichts weiter. Der Browser muss laufen, der Tab nicht. |
| Android (Chrome) | Am besten LT4-Docs als App installieren (Menü › „App installieren“). Kommt auch bei geschlossener App an. |
| iPhone/iPad (ab iOS 16.4) | LT4-Docs zuerst zum Home-Bildschirm hinzufügen (Teilen › „Zum Home-Bildschirm“) und von dort öffnen, dann einschalten. |

Push braucht eine **HTTPS-Adresse** (wie `https://newdocmost.lolotron4.de`). Beim **Abmelden** wird
das Abo dieses Browsers entfernt, damit auf geteilten Schulrechnern keine fremden Meldungen ankommen.

## Was gesendet wird (pro Person)

- **Kategorien**: jede Art einzeln an- oder abwählen. „Seitenaktualisierungen“ ist anfangs aus, weil
  es sonst sehr viele Meldungen werden.
- **Nicht senden, solange ich LT4-Docs geöffnet habe**: keine doppelten Meldungen, wenn man gerade
  sowieso drin ist. Die Glocke zeigt trotzdem alles.
- **Inhalte auf dem Sperrbildschirm verbergen**: statt Seitentitel und Text nur „Du hast eine neue
  Benachrichtigung.“
- **Ruhezeiten**: z. B. 22:00 bis 07:00 keine Push-Meldungen (Zeitzone aus dem Profil).

Seiten, auf die man keinen Zugriff (mehr) hat, lösen keine Meldung aus. Ein Klick auf die Meldung
öffnet die passende Seite.

## Client-App koppeln

Die Client-App braucht dafür kein Passwort:

1. Im Web unter **Einstellungen › Einstellungen › Push-Benachrichtigungen** auf
   **LT4-Docs-App verbinden** klicken. Es erscheint ein Kopplungscode (z. B. `FMXJ-JDZU`, 10 Minuten gültig).
2. In der App **Einstellungen › Benachrichtigungen** öffnen, Server wählen, Code eingeben, **Verbinden**.

Die App fragt dann alle 30 Sekunden nach neuen Meldungen, solange sie läuft (auch wenn sie gesperrt
ist) und zeigt sie als System-Benachrichtigung. Ist die App geschlossen, kommt nichts an. Auf Android
ist deshalb Push im Browser bzw. in der installierten Web-App zuverlässiger.

Das Gerätetoken der App darf **nur** neue Benachrichtigungen abholen, keine Seiten lesen. Es liegt in
`push.json` im App-Datenordner (nicht im verschlüsselten Tresor, damit Meldungen auch bei gesperrter
App ankommen). Entfernen geht in der App (Papierkorb) oder im Web in der Geräteliste.

## Für Admins

| Variable | Bedeutung |
| --- | --- |
| `LT4_PUSH_ENABLED` | `false` schaltet Push für alle ab (Standard `true`). |
| `LT4_VAPID_PUBLIC_KEY`, `LT4_VAPID_PRIVATE_KEY` | Eigene VAPID-Schlüssel. Leer = werden beim ersten Gebrauch erzeugt und in der Datenbank (`lt4_push_vapid`) gespeichert, sind also in Sicherungen enthalten. |
| `LT4_VAPID_SUBJECT` | Kontakt für die Push-Dienste, `mailto:…` oder `https://…`. Standard: `APP_URL`, falls https. |
| `LT4_PUSH_ALLOW_ANY_ENDPOINT` | Nur zum Testen: auch unbekannte Push-Dienste erlauben. Standard sind nur die bekannten Dienste von Google, Mozilla, Apple und Microsoft zugelassen. |

Schlüssel selbst erzeugen (optional): `npx web-push generate-vapid-keys`. Werden die Schlüssel
gewechselt, muss jedes Gerät Push einmal neu einschalten.

Der Server schickt die Meldungen verschlüsselt an den Push-Dienst des Browsers. Dafür braucht der
Container ausgehende HTTPS-Verbindungen; ein Proxy aus `HTTPS_PROXY` wird genutzt (außer für Hosts in
`NO_PROXY`). Abgelaufene Abos löscht der Server automatisch.

## Technik

- Server: `apps/server/src/lt4/push` (eigenes Modul). Hört auf das Ereignis `notification.created`
  der Glocke, Texte in `push-text.ts` (Deutsch/Englisch nach Profilsprache).
- Tabellen `lt4_push_devices` (Browser-Abos und App-Geräte) und `lt4_push_vapid`,
  Migration `20261208T061500-lt4-push`. Einstellungen in `users.settings.lt4Push`.
- API: `/api/lt4-push/info|settings|subscribe|unsubscribe|devices/remove|test|pair-code` (angemeldet),
  `/api/lt4-push/app/pair|poll|unpair` (App, mit Kopplungscode bzw. `Authorization: Bearer <Gerätetoken>`).
- Web: `apps/client/src/lt4/push`, Anzeige und Klick im Service Worker `apps/client/public/lt4-sw.js`.
- App: Rust `apps/client-app/src-tauri/src/push.rs` (Hintergrund-Thread, `tauri-plugin-notification`).
