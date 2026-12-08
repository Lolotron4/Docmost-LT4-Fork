# Chemie und Physik

Seit LT4-Docs v1.28.0 (Client-App 0.16.0) gibt es vier Blöcke für den Chemie- und
Physikunterricht. Alle werden über das `/`-Menü eingefügt (auch über *Einfügen* in der
Symbolleiste) und funktionieren genauso in der Client-App, dort auch ohne Internet.

| Block | `/`-Befehl | Kurz |
| --- | --- | --- |
| Reaktionsgleichung | `/reaktion`, `/chemie` | Gleichungen setzen, prüfen, ausgleichen, als Aufgabe |
| Molekül | `/molekül`, `/struktur` | Strukturformel mit Summenformel und molarer Masse |
| Physik-Formel | `/physik`, `/formel` | Formelrechner mit Einheiten, als Aufgabe |
| Einheiten umrechnen | `/einheiten` | Einheitenrechner, als Aufgabe |
| Periodensystem | `/periodensystem` | interaktiv mit Details |

Die Aufgaben speichern Antworten wie Lückentext und Rechenaufgaben: pro Person, pro Gruppe,
gemeinsam, gar nicht oder „Nicht speichern – nur Lösungen“. Wer die Seite bearbeiten darf, sieht
über das **Diagramm-Symbol** alle Ergebnisse. Die Punkte zählen in der
[Notenübersicht](notenuebersicht.md) und in [Lernpfaden](lernpfade.md)
(1 Punkt je Gleichung, je Physik-Aufgabe bzw. je Molekül).

## Reaktionsgleichung

Gleichungen werden einfach als Text eingegeben und schön gesetzt:

| Eingabe | Bedeutung |
| --- | --- |
| `2 H2 + O2 -> 2 H2O` | Pfeil `->` (oder `→`, `=`), Koeffizienten vorne |
| `N2 + 3 H2 <=> 2 NH3` | Gleichgewichtspfeil |
| `CH4 + 2 O2 ->[Pt] CO2 + 2 H2O` | Text über dem Pfeil (Katalysator, Wärme …) |
| `SO4^2-`, `Fe^3+`, `Na+`, `e-` | Ladungen (auch `Fe3+` bei einatomigen Ionen) |
| `NaCl(s)`, `(aq)`, `(l)`, `(g)` | Aggregatzustände |
| `CuSO4·5H2O` oder `CuSO4*5H2O` | Hydrate |
| `CaCO3 -> CaO + CO2 ↑` | Gas entweicht / `↓` Niederschlag |
| `Ca(OH)2`, `[Fe(CN)6]^4-` | Klammern |

Zwischen den Stoffen ein `+` mit Leerzeichen schreiben (`Na+ + Cl-`).

Jede Gleichung zeigt **Ausgeglichen** oder **Nicht ausgeglichen**. Über die **Waage** öffnet
sich die **Atombilanz** (Atome jedes Elements links und rechts, bei Ionen auch die Ladung).

Im Einstellungsdialog (Stift):

- **Zauberstab = Automatisch ausgleichen**: setzt die kleinsten ganzzahligen Koeffizienten ein
  (auch Redoxgleichungen mit Ladungen und Elektronen).
- **Beispiele** (Knallgas, Verbrennung, Fotosynthese, Neutralisation, Fällung …).
- **Beschriftung** pro Gleichung, z. B. „Verbrennung von Methan“.
- **Molare Massen anzeigen**: unter der Gleichung steht M jedes Stoffes.
- **Stoffmengen-Rechner**: Lesende wählen einen Stoff, geben seine Masse in g ein und sehen
  Stoffmenge und Masse aller anderen Stoffe (nur bei ausgeglichenen Gleichungen ohne Aufgabe).

### Aufgabe: Koeffizienten eintragen

Bei **Aufgabe: Koeffizienten eintragen** die ausgeglichene Gleichung eingeben. Lesende sehen statt
der Zahlen leere Kästchen; leere Kästchen zählen als 1. Geprüft wird, ob die Gleichung mit den
eingetragenen Zahlen wirklich ausgeglichen ist. Mit **Kleinste ganze Zahlen verlangen** (Standard)
zählt z. B. `4 H2 + 2 O2 → 4 H2O` als falsch (mit Hinweis „Ausgeglichen, aber nicht mit den
kleinsten ganzen Zahlen“). Ob Lesende die Atombilanz sehen dürfen, stellst du mit
**Lesende sehen die Atombilanz** ein; sie rechnet dann mit ihren eigenen Koeffizienten.

Fertige Übung: `/` → **Reaktionsgleichungen ausgleichen (Aufgabe)**.

## Molekül

Zeichnet die **Strukturformel** (Skelettformel) eines Stoffes, darunter Name, **Summenformel**
und auf Wunsch die **molare Masse**.

- Links im Dialog: Liste mit ca. 45 Schulstoffen (Alkane, Alkene, Alkohole, Carbonsäuren,
  Aromaten, Zucker, Aminosäuren, Coffein, Aspirin …), durchsuchbar auch nach anderen Namen
  (Essigsäure, Aceton, Traubenzucker).
- **Online suchen (PubChem)**: sucht weitere Stoffe in der Datenbank PubChem (NIH). Dorthin geht
  nur der Suchbegriff. PubChem kennt englische und IUPAC-Namen am besten (z. B. *acetic acid*).
- Oder direkt als **SMILES** eingeben: `CCO` (Ethanol), `c1ccccc1` (Benzol), `CC(=O)O` (Essigsäure).
- **Alle C-Atome beschriften (CH₃, CH₂ …)**: statt der Skelettformel steht an jedem Atom die
  Gruppe mit Wasserstoff (Halbstrukturformel).
- **Höhe** der Zeichnung einstellbar, **Bildunterschrift** optional.

**Aufgabe:** *Lesende geben den Namen ein* (weitere richtige Namen, einer pro Zeile;
Groß-/Kleinschreibung und Leerzeichen sind egal) oder *Lesende geben die Summenformel ein*
(jede Schreibweise mit denselben Atomen zählt, z. B. `C2H6O` oder `C2H5OH`).

Die Zeichnung macht die freie Bibliothek [smiles-drawer](https://github.com/reymond-group/smilesDrawer) (MIT).

## Physik-Formel

Ein **Formelrechner mit Einheiten**. Über **Vorlage** stehen über 20 Formeln bereit
(Geschwindigkeit, Kraft, Gewichtskraft, freier Fall, Energie, Leistung, Dichte, Druck,
Ohmsches Gesetz, elektrische Leistung/Energie, Wärme, ideales Gas, Welle, Linsengleichung,
Stoffmenge, Konzentration, Gasvolumen). Eigene Formeln gehen genauso:

- `E_kin = 1/2 · m · v²`, `p · V = n · R · T`, `1/f = 1/g + 1/b`
- Indizes mit `_` (`v_0`, `F_G`), griechische Buchstaben (`ρ`, `λ`, `Δt`), `²`/`^`, `sqrt`, `sin`, `cos`, `ln`, `π`.

Zu jeder Größe gehören **Bezeichnung**, **Einheit** und ein **Startwert**. Bekannte Konstanten
(`g`, `c`, `R`, `N_A`, `k_B`, `V_m` …) werden als **Konstante** vorgeschlagen.

Lesende wählen die **gesuchte Größe** (jede Größe der Formel, auch wenn sie nicht links steht –
gerechnet wird numerisch) und geben Werte ein, in jeder passenden Einheit: `72 km/h`,
`1,2 t`, `2,5·10^3 m`, `20 °C`. Das Ergebnis lässt sich in jede passende Einheit umschalten.
Passt eine Einheit nicht zur Größe, wird das Feld rot markiert.

Unterstützte Einheiten (mit Vorsätzen k, M, m, µ, n …): m, g, s, A, K, mol, cd, N, J, W, Pa,
V, Ω, C, F, T, Hz, l, min, h, d, a, t, bar, atm, eV, cal, Wh, kWh, Ah, PS, ha, °C, °F, °, %
und zusammengesetzte wie `m/s²`, `g/cm³`, `J/(kg·K)`, `mol/l`.

### Einheiten umrechnen

Über `/einheiten` oder *Einheitenrechner* im Dialog: Wert, Ausgangs- und Zieleinheit.
Unter dem Rechner stehen die Umrechnungen aus dem Dialog (eine pro Zeile: `72 km/h -> m/s`).

### Aufgabenmodus

Mit **Aufgabenmodus** geben Lesende Ergebnisse ein, die automatisch geprüft werden
(**Erlaubte Abweichung** in Prozent, Standard 2 %).

- Formelrechner: eine Aufgabe pro Zeile, z. B.
  `Ein Auto | m = 1,2 t; a = 2,5 m/s²; ? F in kN`
  (Text vor `|` optional, gegebene Werte mit `;` getrennt, gesuchte Größe nach `?`, Einheit nach `in`).
  Fehlende Werte werden aus den Startwerten genommen. **Aufgabe aus den Startwerten
  hinzufügen** erzeugt die Zeile automatisch.
- Einheitenrechner: jede Zeile `72 km/h -> m/s` ist eine Aufgabe.

Lesende dürfen die Einheit mit eingeben (`3000 N` statt `3 kN`), dann wird umgerechnet.

## Periodensystem

Alle 118 Elemente mit deutschen Namen. Oben umschaltbar: Färbung nach **Gruppen**
(Alkalimetalle, Halogene, Edelgase …), **Zustand** bei 20 °C oder **Elektronegativität**.
Suche nach Name, Symbol oder Ordnungszahl. Ein Klick auf ein Element zeigt Atommasse,
Gruppe/Periode, Elektronegativität, Valenzelektronen, **Elektronenkonfiguration**
(z. B. `[Ar] 3d¹⁰ 4s¹`), Schalenbesetzung und ein **Schalenmodell**.

Im Dialog: Elemente **hervorheben** (auch ganze Gruppen auf einmal, der Rest wird blass),
**nur Hauptgruppen**, Atommassen und Namen ein-/ausblenden, Färbung beim Öffnen.

## Export

Beim Word-Export und im Text-Export stehen Gleichungen, Formeln und Moleküle als Text
(Aufgaben mit Lücken). Zeichnungen und Rechner gibt es nur online bzw. in der App.

## Technik

- Knoten `chemeq`, `molecule`, `physcalc`, `periodic` in `packages/editor-ext/src/lib/science`
  (Rechenkern: `chem-utils.ts`, `units.ts`, `phys-expr.ts`, `physcalc-utils.ts`, `elements.ts`).
- Ansicht in `apps/client/src/lt4/science` (von der Client-App mitbenutzt).
- Antworten in `lt4_cloze_answers` über `/api/cloze/*`, keine Migration. Bewertet wird immer gegen
  den aktuellen Seiteninhalt.
- Tests: `apps/server/src/lt4/science/science.spec.ts`.
