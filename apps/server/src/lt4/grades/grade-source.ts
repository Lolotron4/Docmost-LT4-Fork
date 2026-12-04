// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Notenübersicht: Schnittstelle für Blöcke, die Punkte liefern.
//
// Jede Aufgabenart (Lückentext, Auswahlfragen, später Zuordnung, Freitext ...)
// meldet sich mit einer Quelle an:
//
//   @Injectable()
//   export class FreetextGradeSource implements Lt4GradeSource, OnModuleInit {
//     constructor(private readonly registry: GradeSourceRegistry) {}
//     onModuleInit() { this.registry.register(this); }
//     ...
//   }
//
// Die Notenübersicht durchsucht die Seiten eines Bereichs nach den
// Knotentypen aller Quellen (nodeTypes), lässt jede Quelle aus dem Knoten
// einen Block bauen (blockFromNode) und fragt danach die Ergebnisse aller
// gefundenen Blöcke gesammelt ab (results).
import { Injectable, Logger } from '@nestjs/common';

/** Wie ein Block Antworten speichert – entscheidet, wo er gewertet wird. */
export type GradeBlockMode =
  | 'person' // eine Antwort pro Person -> Personen-Ansicht
  | 'group' // eine Antwort pro Gruppe -> Gruppen-Ansicht (optional den Mitgliedern angerechnet)
  | 'shared' // gemeinsam für alle -> wird nicht gewertet
  | 'none'; // nicht gespeichert -> wird nicht gewertet

export interface GradeBlock {
  /** id der Quelle (Lt4GradeSource.id) */
  source: string;
  /** Knotentyp im Editor, z. B. "cloze", "quiz", "freetext" */
  type: string;
  /** Block-ID innerhalb der Seite (clozeId, quizId, freetextId ...) */
  blockId: string;
  pageId: string;
  title: string;
  mode: GradeBlockMode;
  /** Nur bei mode "group": erlaubte Gruppen (leer = alle) */
  groupIds: string[];
  /** Erreichbare Punkte laut aktuellem Seiteninhalt */
  maxPoints: number;
  /** Knotenattribute – nur für die eigene Quelle */
  attrs: Record<string, any>;
}

export interface GradeResult {
  blockId: string;
  pageId: string;
  /** u:<userId> | g:<groupId> | all */
  scopeKey: string;
  /**
   * Erreichte Punkte. null = abgegeben, aber noch nicht bewertet
   * (z. B. Freitext wartet auf die Lehrkraft).
   */
  points: number | null;
  /** Abweichende Maximalpunkte für diese Antwort (sonst die des Blocks) */
  maxPoints?: number | null;
  updatedAt?: Date | string | null;
}

export interface Lt4GradeSource {
  /** Eindeutige Kennung, z. B. "cloze" */
  id: string;
  /** Knotentypen im Seiteninhalt, für die diese Quelle zuständig ist */
  nodeTypes: string[];
  /** Block aus einem ProseMirror-Knoten bauen (null = überspringen) */
  blockFromNode(node: { type: string; attrs?: Record<string, any> }, pageId: string): GradeBlock | null;
  /** Ergebnisse aller übergebenen Blöcke (alle von dieser Quelle) */
  results(ctx: { workspaceId: string; blocks: GradeBlock[] }): Promise<GradeResult[]>;
}

/** Sammelstelle aller Quellen. Quellen melden sich in onModuleInit an. */
@Injectable()
export class GradeSourceRegistry {
  private readonly logger = new Logger(GradeSourceRegistry.name);
  private readonly sources = new Map<string, Lt4GradeSource>();

  register(source: Lt4GradeSource) {
    if (this.sources.has(source.id)) {
      this.logger.warn(`Notenquelle "${source.id}" doppelt angemeldet – ersetze sie`);
    }
    this.sources.set(source.id, source);
  }

  all(): Lt4GradeSource[] {
    return [...this.sources.values()];
  }

  get(id: string) {
    return this.sources.get(id);
  }

  /** Knotentyp -> Quelle */
  byNodeType(): Map<string, Lt4GradeSource> {
    const map = new Map<string, Lt4GradeSource>();
    for (const s of this.sources.values()) for (const t of s.nodeTypes) map.set(t, s);
    return map;
  }
}

/** Gemeinsame Umrechnung der Speicherarten von Lückentext/Quiz & Co. */
export function gradeModeOf(saveMode: unknown): GradeBlockMode {
  switch (saveMode) {
    case 'group':
      return 'group';
    case 'allEdit':
      return 'shared';
    // 'all' = "Nicht speichern – nur Lösungen": es gibt nichts zu bewerten
    case 'all':
    case 'none':
      return 'none';
    default:
      return 'person';
  }
}
