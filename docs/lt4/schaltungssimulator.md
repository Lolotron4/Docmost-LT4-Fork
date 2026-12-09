# Schaltungssimulator

Seit LT4-Docs v1.32.0 (Client-App 0.19.0) gibt es einen Block **Schaltungssimulator** für
Lernfeld 2 der IT-Berufe: Stromkreise zusammenklicken, live simulieren und als Aufgabe stellen.
Der Rechenkern ist eigenständig geschrieben (kein Code von Falstad o. Ä.) und läuft im Browser,
in der Client-App auch ohne Internet.

| `/`-Befehl | Startet mit |
| --- | --- |
| `/schaltung`, `/stromkreis`, `/widerstand` … → *Schaltungssimulator* | Reihenschaltung |
| `/logik`, `/gatter`, `/wahrheitstabelle` … → *Logikschaltung* | UND-Gatter |

Der Block steht auch unter *Einfügen* in der fixierten Symbolleiste.

## Bedienung

Im Bearbeiten-Modus hat der Block eine Werkzeugleiste:

- **Bauteile**: Bauteil wählen, dann im Raster von Anschluss zu Anschluss ziehen (oder klicken).
  Leitungen werden genauso gezogen; Punkte, an denen sich Leitungen treffen, sind verbunden
  (dicker Punkt). Offene Enden werden markiert.
- **Auswählen/Verschieben**: Bauteil anklicken, ziehen verschiebt es, die Endpunkte ziehen ändert
  Länge und Richtung. Rechts erscheinen die Eigenschaften (Name, Werte mit Einheiten wie `4,7k`,
  `100m`, `2,2µ`, Farbe der LED …).
- **Drehen** (Taste `R`), **Löschen** (`Entf`), **Rückgängig** (`Strg + Z`), **Wiederholen** (`Strg + Y`
  oder `Strg + Umschalt + Z`), `Esc` bricht ab. `W` wählt das Draht-Werkzeug, `S` das Auswahl-Werkzeug.
- **Mehrere Bauteile**: auf freier Fläche einen Rahmen aufziehen, mit `Shift`/`Strg` + Klick
  einzelne hinzunehmen oder abwählen, `Strg + A` wählt alles. Die Auswahl gemeinsam ziehen oder mit
  den Pfeiltasten verschieben, `Entf` löscht sie. Leitungen, die an verschobenen Bauteilen hängen,
  werden mitgezogen.
- **Kopieren**: `Strg + C` kopiert, `Strg + X` schneidet aus, `Strg + V` fügt an der Mausposition ein –
  auch in eine andere Schaltung (eigene Bausteine werden mitkopiert).
- **Zoom**: Lupen-Knöpfe unter der Schaltung oder `Strg` + Mausrad (50 % bis 400 %, Klick auf die
  Prozentzahl setzt zurück). Vergrößert lässt sich die Fläche mit der mittleren Maustaste verschieben,
  im Lesemodus auch durch Ziehen auf freier Fläche.
- **Vollbild**: Knopf oben rechts im Block; die Schaltung füllt dann den ganzen Bildschirm, `Esc` beendet es.
- **Beispiele**: Reihenschaltung, Parallelschaltung, LED mit Vorwiderstand, Kondensator laden,
  Wechselschaltung, Leistung messen, UND-Gatter, Binär → Dezimal, Halbaddierer, 7408 mit Versorgung, Leer.
- **Einstellungen** (Zahnrad): Titel, Aufgabentext, Größe der Zeichenfläche, Stromfluss/Spannung/Werte
  anzeigen, Geschwindigkeit, Ausprobieren erlauben, Messwerte verbergen, Aufgaben.

Unter der Schaltung laufen Zeit, Pause, Neustart und Geschwindigkeit (1 % bis 400 %). Fährt man
mit der Maus über ein Bauteil, zeigt die Statuszeile Spannung, Strom, Leistung und Widerstand.
Schalter, Taster und Logikeingänge schaltet man mit einem Klick, Potentiometer mit einem Schieberegler
– auch im Lesemodus.

**Darstellung**: Leitungen färben sich nach Spannung (grün = Plus, grau = 0 V, rot = negativ),
gelbe Punkte zeigen den Stromfluss (Geschwindigkeit ~ Stromstärke), Lampen leuchten nach Leistung,
LEDs in ihrer Farbe. Warnungen erscheinen bei Kurzschluss, Überlast, durchgebrannter Lampe/LED und
ausgelöster Sicherung.

**Ausprobieren**: Lesende können eine eigene Kopie der Schaltung verändern (wird nicht gespeichert)
und mit *Zurück zur Originalschaltung* wieder zurück. In Aufgaben ist das erst nach dem Lösen bzw.
mit sichtbarer Lösung möglich, damit niemand einfach selbst nachmisst.

## Bauteile

| Gruppe | Bauteile |
| --- | --- |
| Quellen | Gleichspannungsquelle (mit Innenwiderstand), Wechselspannungsquelle (Frequenz), Masse |
| Widerstände | Widerstand, Potentiometer, Lampe (Nennspannung/-leistung), Sicherung |
| Schalter | Schalter, Taster, Wechselschalter |
| Halbleiter | Diode, LED (5 Farben, Flussspannung, max. Strom) |
| Energiespeicher | Kondensator, Spule |
| Messgeräte | Amperemeter, Voltmeter, Leistungsmesser (mit Effektivwerten bei Wechselspannung) |
| Logik | UND, ODER, NICHT, NAND, NOR, XOR, XNOR, Logikeingang, Takt, Logikausgang (Lampe), Dezimalanzeige (LCD) |
| Bausteine | 7400, 7402, 7404, 7408, 7432, 7486 und eigene Bausteine |

Die **Dezimalanzeige** hat 1 bis 8 Eingänge (höchstwertiges Bit oben, die Wertigkeit steht am Eingang)
und zeigt die Zahl auf einem LCD mit 7-Segment-Ziffern – wahlweise dezimal, hexadezimal oder als BCD
(je 4 Bit eine Ziffer, ungültige Tetraden als „E“). Beispiel: *Binär → Dezimal*.

Logikgatter arbeiten mit 5 V (≥ 2,5 V gilt als 1). Ein Logikeingang ist ein Schalter zwischen 0 V und
5 V, ein Logikausgang eine Anzeige-Lampe.

## 74xx-Bausteine

Die Bausteine sind 14-polige DIP-Gehäuse mit der echten Pinbelegung (Pin 1 oben links, gegen den
Uhrzeigersinn, VCC an Pin 14, GND an Pin 7). Wie in echt arbeiten sie **nur, wenn VCC und GND
angeschlossen sind** – also eine Quelle mit 5 V zwischen Pin 14 und Pin 7 (bzw. Masse an Pin 7).
Beim Überfahren eines Pins zeigt die Statuszeile seinen Namen (z. B. `1A`, `1Y`, `VCC`).

| Baustein | Inhalt |
| --- | --- |
| 7400 | 4× NAND |
| 7402 | 4× NOR |
| 7404 | 6× NICHT |
| 7408 | 4× UND |
| 7432 | 4× ODER |
| 7486 | 4× XOR |

## Eigene Bausteine

Eine eigene Schaltung lässt sich als Baustein speichern und wiederverwenden:

1. Die Schaltung bauen und ihre Anschlüsse mit dem Bauteil **Pin** markieren und benennen
   (z. B. `A`, `B`, `S`, `C`). Pins, deren Symbol links liegt (Eingänge), kommen von oben nach unten
   auf die linke Seite des Bausteins, die anderen von unten nach oben auf die rechte Seite.
2. *Bausteine → Als Baustein speichern*: Name und Beschreibung eingeben.
   Die **Pin-Reihenfolge** lässt sich dort mit den Pfeilen ändern; eine Vorschau zeigt das Gehäuse
   (Pins 1 … n/2 links von oben, die übrigen rechts von unten, bei ungerader Anzahl bleibt rechts oben
   ein Pin frei). *Automatische Reihenfolge* stellt die Anordnung nach Lage wieder her.
3. Der Baustein landet in der **Baustein-Bibliothek des Arbeitsbereichs** und steht allen in allen
   Schaltungen unter *Bausteine* zur Verfügung. Er wird zusätzlich in den Block kopiert, in dem er
   benutzt wird – die Schaltung funktioniert also weiter, auch wenn der Bibliothekseintrag später
   gelöscht oder geändert wird.

**Bearbeiten**: Im Menü *Bausteine* steht bei eigenen Einträgen ein Stift. Damit öffnet sich die
Schaltung des Bausteins im Block (die Schaltung des Blocks bleibt solange unverändert). Nach den
Änderungen *Baustein speichern* – Name und Beschreibung lassen sich dabei anpassen – oder *Abbrechen*.
Der Block, in dem bearbeitet wurde, übernimmt die neue Fassung sofort. Andere Schaltungen behalten ihre
Kopie; wer sie bearbeitet, sieht den Hinweis „neuere Fassung in der Bibliothek“ und kann mit
*Aktualisieren* übernehmen.

**Hineinschauen**: Ein Doppelklick auf einen eigenen Baustein öffnet ein Fenster mit seiner inneren
Schaltung – auch im Lesemodus. Die Ansicht ist schreibgeschützt und läuft live mit: Leitungen und
Ausgänge zeigen die aktuellen Pegel, schaltet man außen einen Eingang um, ändert sich auch die
Innenansicht. Enthaltene eigene Bausteine öffnet ein weiterer Doppelklick (Pfad oben zum Zurückgehen).
Verborgene Messwerte bleiben auch hier verborgen; 74xx-Bausteine haben keine Innenansicht.

**Exportieren/Importieren**: Im Menü *Bausteine* lädt *Eigene Bausteine exportieren* alle Bausteine der
Bibliothek als Datei `bausteine.lt4chips.json` herunter, der Pfeil an einem Eintrag nur diesen einen.
*Bausteine importieren* liest so eine Datei ein (auch auf einem anderen Server oder in der Client-App);
Bausteine mit gleichem Namen und gleicher Schaltung werden übersprungen. Enthaltene Unterbausteine
werden mitgenommen.

Eigene Bausteine dürfen auch andere Bausteine enthalten (z. B. ein Volladdierer aus zwei
Halbaddierern). Eigene Einträge kann jede Person löschen; fremde Einträge nur, wer das Rollenrecht
*Vorlagen verwalten* hat. In der Client-App liegt die Bibliothek lokal auf dem Gerät.

## Aufgaben

In den Einstellungen unter *Aufgaben* den Aufgabenmodus einschalten und Fragen hinzufügen:

| Art | Was eingegeben wird |
| --- | --- |
| Größe berechnen | Spannung, Strom, Leistung oder Widerstand an einem Bauteil, mit Einheit (z. B. `40 mA` oder `0,04`) |
| Ausgang bestimmen | Pegel 0 oder 1 an einem Logikausgang bei der aktuellen Schalterstellung |
| Wahrheitstabelle | Ausgänge für alle Kombinationen der Logikeingänge (bis 5 Eingänge, 4 Ausgänge, Zellen per Klick 0/1) |

Die richtige Lösung rechnet der Simulator selbst aus (Gleichstrom-Arbeitspunkt, Logik im
Ruhezustand), auch auf dem Server zum Bewerten. Die Toleranz (Standard 2 %) ist einstellbar.
Damit die Aufgabe Sinn ergibt, kann man bei einzelnen Bauteilen **Wert verbergen** einschalten
(angezeigt wird dann z. B. `R = ?`) und **Messwerte verbergen** für die ganze Schaltung. Lesende sehen
in Aufgaben in der Statuszeile nur die Werte der Messgeräte.

Antworten werden wie bei Lückentext gespeichert (pro Person, pro Gruppe, gemeinsam, nicht speichern
oder „Nicht speichern – nur Lösungen“). *Prüfen* und *Lösung zeigen* lassen sich einzeln abschalten.
Wer die Seite bearbeiten darf, sieht über das Diagramm-Symbol alle Ergebnisse. Die Punkte (1 je Frage
bzw. je Tabellenzelle) zählen in der [Notenübersicht](notenuebersicht.md) und in
[Lernpfaden](lernpfade.md).

Im [Prüfungsmodus](pruefungsmodus.md) sind Prüfen, Lösung und Ausprobieren gesperrt, und bei Aufgaben
werden die Messwerte verborgen.

## Grenzen

- Aufgaben verwenden den Gleichstrom-Arbeitspunkt: Wechselspannungsquellen zählen dort als 0 V,
  Kondensatoren als offen, Spulen als Leitung.
- Logikgatter sind ideal mit einer Verzögerung von einem Rechenschritt; keine Zeitdiagramme.
- Dioden/LEDs sind vereinfachte Modelle; Transistoren und Operationsverstärker gibt es (noch) nicht.
- Sehr große Schaltungen (viele Hundert Bauteile) werden langsam.
