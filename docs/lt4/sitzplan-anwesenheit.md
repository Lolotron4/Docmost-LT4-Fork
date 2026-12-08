# Sitzplan & Anwesenheit

Ab **LT4-Docs v1.28.0** (Client-App 0.16.0) gibt es den Block **Sitzplan**: ein Sitzplan zum Ziehen,
eine Anwesenheitsliste pro Tag mit Auswertung und Zufallsgruppen – alles in einem Block auf einer Seite,
z. B. auf der Startseite einer Klasse.

## Einfügen

Im Editor `/sitzplan` tippen (auch `/anwesenheit`, `/klassenbuch`). `/zufallsgruppen` fügt denselben
Block ein, startet aber gleich im Reiter **Gruppen**.

Beim Einfügen öffnen sich die Einstellungen (Zahnrad):

- **Titel**, z. B. „Klasse 7b – Raum 104“
- **Spalten** und **Reihen** des Raums (bis 12 × 10). Neu eingefügt: Zweiertische mit Gang dazwischen.
- **Personen**: ein Name pro Zeile. Personen ohne Konto gehen auch (reine Klassenliste).
- **Mitglieder einer Gruppe hinzufügen**: übernimmt alle Mitglieder einer Gruppe (z. B. „Klasse 7b“) und
  verknüpft sie mit ihrem Konto. Gleichnamige Einträge ohne Konto werden verknüpft statt doppelt angelegt.
- **Neue Personen auf freie Plätze setzen** (Standard: an)
- **Anwesenheit führen**, **Lernende sehen ihre eigene Anwesenheit**, **Verspätet zählt in der Quote als anwesend**

## Sitzplan

- Namen **ziehen** (Maus, Stift oder Finger) oder zwei Plätze nacheinander **anklicken**, um zu tauschen.
- **Plätze bearbeiten**: leere Felder anklicken fügt Tische hinzu, Tische anklicken entfernt sie.
- **Verteilen**: zufällig, alphabetisch oder alle Plätze leeren. Wer keinen Platz hat, steht unter
  „Ohne Platz“ und kann von dort auf einen Platz gezogen werden.
- **Zufällige Person**: zieht jemanden (ohne Wiederholung, bis alle dran waren). Wer heute als *fehlt* oder
  *entschuldigt* eingetragen ist, wird nicht gezogen.
- Die Tafel ist oben. Lesende sehen den Sitzplan, ihr eigener Platz ist mit ★ markiert.

## Anwesenheit

Reiter **Anwesenheit** (nur mit Recht, siehe unten):

- Datum wählen (Pfeile für Vortag/nächster Tag, „Heute“).
- **Alle übrigen anwesend** trägt alle noch nicht erfassten als anwesend ein.
- Platz anklicken wechselt: anwesend → fehlt → verspätet → entschuldigt → nicht erfasst.
- Umschalter **Liste**: alle Personen mit Knöpfen und einer **Notiz** pro Eintrag (z. B. „Attest“).
- Die Zähler oben zeigen, wie viele anwesend, fehlend usw. sind.
- Im Reiter Sitzplan sind die heutigen Einträge farbig hinterlegt.

Reiter **Auswertung**:

- Pro Person: anwesend, fehlt, verspätet, entschuldigt und **Quote** (Balken: grün ab 90 %, gelb ab 75 %).
  Klick auf die Spaltenköpfe sortiert nach Name, Fehltagen oder Quote.
- Zeitraum **Von/Bis**, **Tage zeigen** blendet ein Klassenbuch-Raster ein (A/F/V/E).
- **CSV** für Excel/LibreOffice (Semikolon, mit allen Tagen).
- Papierkorb löscht alle Einträge dieses Sitzplans (z. B. neues Schuljahr).

## Wer darf was?

| | Sitzplan sehen | Sitzplan/Personen/Gruppen ändern | Anwesenheit sehen und eintragen |
| --- | --- | --- | --- |
| Lesende (z. B. Schülerinnen und Schüler) | ✓ | – | nur eigene, falls erlaubt |
| Wer die Seite bearbeiten darf | ✓ | ✓ | ✓ |
| Rollenrecht **Gesamte Anwesenheit sehen und eintragen** | ✓ | nur mit Schreibrecht | ✓ (in jedem Sitzplan, den man öffnen kann) |

- Die Anwesenheit steht **nicht** im Seiteninhalt, sondern in der Tabelle `lt4_attendance` auf dem Server.
  Lesende bekommen sie nie zu sehen – die Schnittstelle antwortet ihnen mit 403.
- **Meine Anwesenheit**: Ist „Lernende sehen ihre eigene Anwesenheit“ an und die Person mit ihrem Konto
  verknüpft (über „Mitglieder einer Gruppe hinzufügen“), sieht sie ihre eigene Quote und die Tage, an denen
  sie gefehlt hat oder zu spät war – nie die der anderen.
- Das Rollenrecht `attendance` (Einstellungen → Rollen) bekommen beim Update alle Rollen, die schon die
  Notenübersicht aller Bereiche sehen durften; Admins haben es standardmäßig.
- Namen im Sitzplan sind für alle sichtbar, die die Seite lesen dürfen (auch über Gastlinks). Für eine
  reine Anwesenheitsliste die Seite also nicht öffentlich teilen.

## Gruppen

Reiter **Gruppen**:

- **Personen pro Gruppe** (Reste werden verteilt, keine Mini-Gruppe) oder **Anzahl Gruppen**.
- **Nur heute Anwesende**: wer heute fehlt oder entschuldigt ist, kommt in keine Gruppe.
- **Neu mischen**, Gruppennamen anklicken zum Umbenennen, Namen in andere Gruppen ziehen.
- **Im Sitzplan zeigen** färbt die Plätze nach Gruppe.
- Die Gruppen stehen im Seiteninhalt und sind für alle sichtbar, die die Seite lesen.

## Client-App

In der Client-App funktioniert der Block genauso. Die Anwesenheit liegt dort **nur auf dem Gerät**
(privates Klassenbuch, auch ohne Internet). Beim Export als `.lt4docs` oder beim Hochladen auf den Server
wandern Sitzplan, Personen und Gruppen mit, die Anwesenheit nicht.

## Export

HTML, Markdown, Word und Druck enthalten den Sitzplan als Tabelle (Tafel oben) und die Gruppen –
ohne Anwesenheit.

## Technik

- Knoten `seating` in `packages/editor-ext/src/lib/seating` (Attribute: `seatingId`, `title`, `cols`, `rows`,
  `people`, `seats`, `groups`, `showGroups`, `attendance`, `showOwn`, `lateCountsPresent`).
- Server: `apps/server/src/lt4/seating`, Schnittstelle `/api/seating/state|mark|summary|reset|group-members`,
  Migration `20261208T013700-lt4-attendance` (Tabelle + Rollenrecht).
- Oberfläche: `apps/client/src/lt4/seating` (wird von der Client-App mitbenutzt).
