# Notenübersicht

Die Notenübersicht sammelt die Punkte aus allen Aufgabenblöcken eines Bereichs
(Lückentext, Auswahlfragen; weitere Aufgabenarten können sich einklinken) und
zeigt sie als Tabelle pro Person oder pro Gruppe, mit Prozent und Note.

Aufruf: linke Seitenleiste > **Notenübersicht** (`/grades`). Der Eintrag
erscheint nur, wenn man in mindestens einem Bereich Noten sehen darf.

## Wer sieht was?

- Mit dem Rollenrecht **Alle Notenübersichten sehen** (`grades`): alle Bereiche,
  alle Seiten. Owner und Admin haben es standardmäßig; bestehende Rollen mit
  "Alle Abgaben verwalten" bekommen es beim Update dazu.
- Sonst: Bereiche, in denen man Schreiber oder Admin ist, und darin nur Seiten,
  die man bearbeiten darf (wie bei den Ergebnissen am einzelnen Block).
  Ausgeblendete Seiten werden als Hinweis gezählt.
- Lernende (nur Leserecht) sehen keine Notenübersicht.

## Punkte

- Lückentext: 1 Punkt pro Lücke, Auswahlfragen: 1 Punkt pro Frage.
- Ausgewertet wird immer gegen die aktuelle Lösung auf der Seite.
- Blöcke mit Speicherart "Für alle" oder "Nicht speichern" werden nicht gewertet.
- Blöcke "pro Person" zählen in der Personen-Ansicht, Blöcke "pro Gruppe" in
  der Gruppen-Ansicht. Auf Wunsch werden Gruppenergebnisse den Mitgliedern
  angerechnet (bestes Ergebnis ihrer Gruppen).
- Nicht bearbeitete Aufgaben zählen wahlweise mit 0 Punkten oder gar nicht.
- Abgegebene, aber noch nicht bewertete Antworten (z. B. Freitext) erscheinen
  als "offen" und zählen noch nicht.

## Filter und Export

- **Seiten**: ganzer Bereich oder eine Seite mit allen Unterseiten (z. B. ein
  Fach oder eine Einheit).
- **CSV exportieren**: Semikolon, Dezimalkomma, UTF-8 – öffnet sich direkt in
  Excel und LibreOffice.

## Notenschlüssel

Pro Bereich einstellbar (gilt für alle, die die Übersicht sehen), gespeichert in
`spaces.settings.lt4Grades`. Vorlagen: 1–6 (Standard: 85/70/55/40/20 %),
15–0 Punkte, A–F, bestanden/nicht bestanden.

## Für Entwickler: weitere Aufgabenarten anbinden

Server: `apps/server/src/lt4/grades/grade-source.ts`. Eine Aufgabenart meldet
sich als `Lt4GradeSource` an (Vorbild `cloze-grade-source.ts`):

```ts
@Injectable()
export class MyGradeSource implements Lt4GradeSource, OnModuleInit {
  readonly id = 'my';
  readonly nodeTypes = ['myNode'];
  constructor(private readonly registry: GradeSourceRegistry) {}
  onModuleInit() { this.registry.register(this); }
  blockFromNode(node, pageId) { /* GradeBlock mit mode, maxPoints */ }
  async results({ workspaceId, blocks }) { /* GradeResult[]: scopeKey u:/g:, points (null = offen) */ }
}
```

API: `POST /api/grades/spaces`, `POST /api/grades/overview {spaceId}`,
`POST /api/grades/scale {spaceId, scale | null}`.
