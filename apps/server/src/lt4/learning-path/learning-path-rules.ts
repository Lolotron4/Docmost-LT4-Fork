// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Lernpfade: reine Regeln (ohne Datenbank), damit sie sich leicht testen lassen.
//
// Ein Lernpfad hängt an einer Seite (der "Startseite"). Ihre direkten
// Unterseiten sind – in der Reihenfolge der Seitenleiste – die Schritte.
// Schritt 1 ist immer offen. Jeder weitere Schritt hat eine Bedingung, die
// sich auf den Schritt davor bezieht:
//
//   open      – offen, sobald der Schritt davor offen ist
//   done      – Schritt davor als "Erledigt" markiert
//   answered  – alle Aufgaben im Schritt davor bearbeitet
//   score     – im Schritt davor mindestens X % der Punkte erreicht
//
// Hat der Schritt davor keine gewerteten Aufgaben, gilt bei "answered" und
// "score" stattdessen "Erledigt". Eine Lehrkraft kann einen Schritt für eine
// Person auch von Hand freischalten.

export const LEARNING_PATH_RULE_TYPES = ['open', 'done', 'answered', 'score'] as const;
export type LearningPathRuleType = (typeof LEARNING_PATH_RULE_TYPES)[number];

export interface LearningPathRule {
  type: LearningPathRuleType;
  /** Nur bei "score": Mindestprozent 0–100 */
  minPercent?: number;
}

export interface LearningPathSettings {
  /** Bedingung für alle Schritte ohne eigene Bedingung */
  defaultRule: LearningPathRule;
  /** Eigene Bedingungen pro Schritt (Seiten-ID) */
  steps: Record<string, LearningPathRule>;
  /**
   * Auch Personen mit Schreibrecht durchlaufen den Pfad (z. B. wenn
   * Schülerinnen und Schüler im Bereich schreiben dürfen). Ausgenommen
   * bleiben dann nur Bereichs-Admins, Workspace-Admins und wer den Pfad
   * angelegt hat.
   */
  includeWriters: boolean;
}

export const DEFAULT_RULE: LearningPathRule = { type: 'score', minPercent: 60 };

export function sanitizeRule(value: unknown, fallback: LearningPathRule = DEFAULT_RULE): LearningPathRule {
  const v = value as any;
  const type = LEARNING_PATH_RULE_TYPES.includes(v?.type) ? (v.type as LearningPathRuleType) : fallback.type;
  if (type !== 'score') return { type };
  const raw = Number(v?.minPercent ?? fallback.minPercent ?? DEFAULT_RULE.minPercent);
  const minPercent = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 60;
  return { type, minPercent };
}

export function sanitizeSettings(value: unknown): LearningPathSettings {
  const v = (value ?? {}) as any;
  const defaultRule = sanitizeRule(v.defaultRule, DEFAULT_RULE);
  const steps: Record<string, LearningPathRule> = {};
  if (v.steps && typeof v.steps === 'object') {
    for (const [pageId, rule] of Object.entries(v.steps).slice(0, 500)) {
      if (!/^[0-9a-f-]{36}$/i.test(pageId)) continue;
      steps[pageId] = sanitizeRule(rule, defaultRule);
    }
  }
  return { defaultRule, steps, includeWriters: !!v.includeWriters };
}

/** Ergebnis einer Person in einem Schritt (Aufgaben auf der Seite). */
export interface StepStats {
  /** Anzahl gewerteter Aufgabenblöcke */
  blocks: number;
  /** davon bearbeitet (Antwort vorhanden) */
  answered: number;
  /** davon abgegeben, aber noch nicht bewertet (z. B. Freitext) */
  pending: number;
  points: number;
  maxPoints: number;
  /** Prozent (0–100) oder null, wenn es nichts zu erreichen gibt */
  percent: number | null;
}

export interface StepInput {
  pageId: string;
  rule: LearningPathRule;
  stats: StepStats;
  /** Person hat den Schritt als erledigt markiert */
  done: boolean;
  /** Lehrkraft hat den Schritt für die Person freigeschaltet */
  override: boolean;
}

export interface StepState {
  pageId: string;
  unlocked: boolean;
  /** Bedingung dieses Schritts erfüllt (ohne Blick auf die Schritte davor) */
  conditionMet: boolean;
  /** Bedingung wurde durch "Erledigt" ersetzt, weil es keine Aufgaben gibt */
  fallbackToDone: boolean;
  /** Schritt gilt als geschafft: Bedingung für den nächsten Schritt erfüllt */
  passed: boolean;
  override: boolean;
}

export function emptyStats(): StepStats {
  return { blocks: 0, answered: 0, pending: 0, points: 0, maxPoints: 0, percent: null };
}

/**
 * Prüft, ob die Bedingung `rule` (eines Schritts) durch das Ergebnis im
 * Schritt davor erfüllt ist.
 */
export function ruleMet(
  rule: LearningPathRule,
  prev: { stats: StepStats; done: boolean },
): { met: boolean; fallbackToDone: boolean } {
  switch (rule.type) {
    case 'open':
      return { met: true, fallbackToDone: false };
    case 'done':
      return { met: prev.done, fallbackToDone: false };
    case 'answered':
      if (!prev.stats.blocks) return { met: prev.done, fallbackToDone: true };
      return { met: prev.stats.answered >= prev.stats.blocks, fallbackToDone: false };
    case 'score': {
      if (!prev.stats.maxPoints || prev.stats.percent === null) {
        return { met: prev.done, fallbackToDone: true };
      }
      const min = rule.minPercent ?? DEFAULT_RULE.minPercent!;
      // kleine Rundungsfehler (z. B. 2/3 = 66,666 %) nicht gegen die Person werten
      return { met: prev.stats.percent + 1e-9 >= min, fallbackToDone: false };
    }
    default:
      return { met: false, fallbackToDone: false };
  }
}

/** Freischaltung aller Schritte für eine Person. */
export function evaluatePath(steps: StepInput[]): StepState[] {
  const out: StepState[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    let unlocked: boolean;
    let conditionMet = true;
    let fallbackToDone = false;
    if (i === 0) {
      unlocked = true;
    } else {
      const prev = steps[i - 1];
      const r = ruleMet(step.rule, prev);
      conditionMet = r.met;
      fallbackToDone = r.fallbackToDone;
      unlocked = step.override || (out[i - 1].unlocked && conditionMet);
    }
    out.push({ pageId: step.pageId, unlocked, conditionMet, fallbackToDone, passed: false, override: step.override });
  }
  // "geschafft" = der nächste Schritt wäre von hier aus freigeschaltet
  for (let i = 0; i < steps.length; i++) {
    if (!out[i].unlocked) continue;
    if (i + 1 < steps.length) {
      out[i].passed = ruleMet(steps[i + 1].rule, steps[i]).met;
    } else {
      // letzter Schritt: geschafft, wenn er nach der Standardbedingung erfüllt wäre
      const s = steps[i];
      out[i].passed = s.stats.blocks
        ? s.stats.answered >= s.stats.blocks || s.done
        : s.done;
    }
  }
  return out;
}

/**
 * Punkte einer Person in einem Schritt aus den Blöcken und Ergebnissen der
 * Notenquellen berechnen.
 */
export function statsFor(
  blocks: { blockId: string; mode: string; groupIds: string[]; maxPoints: number }[],
  results: { blockId: string; scopeKey: string; points: number | null; maxPoints?: number | null }[],
  user: { userId: string; groupIds: Set<string> },
): StepStats {
  const stats = emptyStats();
  const byBlock = new Map<string, typeof results>();
  for (const r of results) {
    const list = byBlock.get(r.blockId) ?? [];
    list.push(r);
    byBlock.set(r.blockId, list);
  }
  for (const b of blocks) {
    if (b.mode !== 'person' && b.mode !== 'group') continue;
    stats.blocks += 1;
    const list = byBlock.get(b.blockId) ?? [];
    let best: (typeof results)[number] | null = null;
    for (const r of list) {
      let mine = false;
      if (b.mode === 'person') mine = r.scopeKey === `u:${user.userId}`;
      else if (r.scopeKey.startsWith('g:')) {
        const g = r.scopeKey.slice(2);
        mine = user.groupIds.has(g) && (!b.groupIds.length || b.groupIds.includes(g));
      }
      if (!mine) continue;
      if (!best || (r.points ?? -1) > (best.points ?? -1)) best = r;
    }
    const max = Number(best?.maxPoints ?? b.maxPoints) || 0;
    stats.maxPoints += max;
    if (!best) continue;
    stats.answered += 1;
    if (best.points === null) stats.pending += 1;
    else stats.points += Math.max(0, Math.min(max || best.points, best.points));
  }
  stats.percent = stats.maxPoints > 0 ? (stats.points * 100) / stats.maxPoints : null;
  return stats;
}
