// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Prüfungsmodus: reine Regeln (ohne Datenbank), damit sie testbar bleiben.

export type ExamLockScope = 'none' | 'space' | 'workspace';

export interface ExamSettings {
  /** Bearbeitungszeit in Minuten */
  durationMin: number;
  /** Andere Seiten während der Prüfung sperren */
  lockScope: ExamLockScope;
  /** Gilt auch für Personen mit Schreibrecht (nur Bereichs-Admins & Co. ausgenommen) */
  includeWriters: boolean;
  /** Hinweistext für Lernende (erscheint vor dem Start und während der Prüfung) */
  instructions: string;
}

export const EXAM_MAX_DURATION_MIN = 600;
export const EXAM_MAX_EXTRA_MIN = 600;
/** Kurze Gnadenfrist für Speicheraufrufe, die gerade unterwegs sind */
export const EXAM_SAVE_GRACE_MS = 15_000;

export const DEFAULT_EXAM_SETTINGS: ExamSettings = {
  durationMin: 45,
  lockScope: 'workspace',
  includeWriters: false,
  instructions: '',
};

export function sanitizeExamSettings(raw: unknown): ExamSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const duration = Math.round(Number(r.durationMin));
  return {
    durationMin:
      Number.isFinite(duration) && duration >= 1
        ? Math.min(EXAM_MAX_DURATION_MIN, duration)
        : DEFAULT_EXAM_SETTINGS.durationMin,
    lockScope: ['none', 'space', 'workspace'].includes(r.lockScope)
      ? r.lockScope
      : DEFAULT_EXAM_SETTINGS.lockScope,
    includeWriters: r.includeWriters === true,
    instructions: typeof r.instructions === 'string' ? r.instructions.slice(0, 2000) : '',
  };
}

export interface ExamTimes {
  startsAt: Date | null;
  endsAt: Date | null;
  endedAt: Date | null;
  releasedAt: Date | null;
}

export interface AttemptTimes {
  startedAt?: Date | null;
  submittedAt?: Date | null;
  extraMinutes?: number | null;
  submitKind?: string | null;
}

/** Gesamtstatus aus Sicht der Lehrkraft. */
export type ExamStatus = 'draft' | 'scheduled' | 'running' | 'ended' | 'released';

export function examStatus(exam: ExamTimes, now = new Date()): ExamStatus {
  if (exam.releasedAt) return 'released';
  if (!exam.startsAt) return 'draft';
  if (now < exam.startsAt) return 'scheduled';
  if (exam.endedAt && exam.endedAt <= now) return 'ended';
  if (exam.endsAt && now >= exam.endsAt) return 'ended';
  return 'running';
}

/** Persönliches Ende: Ende für alle plus Zusatzzeit (früher, wenn die Lehrkraft beendet). */
export function personalEnd(exam: ExamTimes, attempt?: AttemptTimes | null): Date | null {
  if (!exam.endsAt) return null;
  const extra = Math.max(0, Number(attempt?.extraMinutes) || 0);
  const end = new Date(exam.endsAt.getTime() + extra * 60_000);
  if (exam.endedAt && exam.endedAt < end) return exam.endedAt;
  return end;
}

/** Zustand einer teilnehmenden Person. */
export type ParticipantPhase = 'waiting' | 'active' | 'done' | 'released';

export function participantPhase(
  exam: ExamTimes,
  attempt?: AttemptTimes | null,
  now = new Date(),
): ParticipantPhase {
  if (exam.releasedAt) return 'released';
  if (!exam.startsAt || now < exam.startsAt) return 'waiting';
  if (attempt?.submittedAt) return 'done';
  const end = personalEnd(exam, attempt);
  if (end && now >= end) return 'done';
  return 'active';
}

/** Darf noch gespeichert werden? (mit kurzer Gnadenfrist nach Zeitablauf) */
export function canStillSave(exam: ExamTimes, attempt?: AttemptTimes | null, now = new Date()): boolean {
  if (exam.releasedAt) return false;
  if (!exam.startsAt || now < exam.startsAt) return false;
  if (attempt?.submittedAt) {
    // Abgabe durch Zeitablauf: laufende Speicheraufrufe noch annehmen
    return (
      attempt.submitKind === 'time' &&
      now.getTime() - new Date(attempt.submittedAt).getTime() < EXAM_SAVE_GRACE_MS
    );
  }
  const end = personalEnd(exam, attempt);
  if (!end) return true;
  return now.getTime() < end.getTime() + EXAM_SAVE_GRACE_MS;
}

/** Restzeit in Millisekunden (0 = abgelaufen, null = noch nicht gestartet). */
export function remainingMs(exam: ExamTimes, attempt?: AttemptTimes | null, now = new Date()): number | null {
  const end = personalEnd(exam, attempt);
  if (!end || !exam.startsAt || now < exam.startsAt) return null;
  return Math.max(0, end.getTime() - now.getTime());
}
