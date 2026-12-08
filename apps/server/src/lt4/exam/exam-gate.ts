// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Prüfungsmodus: Sperrprüfung für den Docmost-Kern.
//
// Wie bei den Lernpfaden meldet sich der Prüfungsdienst beim Start hier an;
// der Kern (PageAccessService, Collaboration, Suche, Export) ruft nur diese
// Funktionen auf. Ohne angemeldeten Dienst ist nichts gesperrt.
import { ForbiddenException } from '@nestjs/common';

/** Prüfung noch nicht gestartet (oder Unterseite der Prüfung vor der Freigabe) */
export const EXAM_WAITING = 'LT4_EXAM_WAITING';
/** Andere Seite, während die Person in einer laufenden Prüfung ist */
export const EXAM_ACTIVE = 'LT4_EXAM_ACTIVE';
/** Rohinhalt der Prüfungsseite (Verlauf, Export, Kopie ...) während der Prüfung */
export const EXAM_CONTENT = 'LT4_EXAM_CONTENT';
/** Antworten nach der Abgabe bzw. nach Ablauf der Zeit ändern */
export const EXAM_ANSWERS_LOCKED = 'LT4_EXAM_ANSWERS_LOCKED';

export type ExamAccess =
  /** Prüfungsseite (oder Unterseite) vor dem Start bzw. vor der Freigabe */
  | { kind: 'waiting'; examId: string; examPageId: string; startsAt: string | null; subpage: boolean }
  /** Andere Seite während der eigenen laufenden Prüfung */
  | { kind: 'elsewhere'; examId: string; examPageId: string }
  /** Die Prüfungsseite selbst: nur bereinigt ansehen, nicht bearbeiten */
  | { kind: 'exam'; examId: string; examPageId: string; done: boolean };

export interface ExamGate {
  accessFor(userId: string, page: { id: string; spaceId: string }): Promise<ExamAccess | null>;
  /** Seiten, deren Inhalt die Person gerade nicht sehen darf (Suche, Export) */
  lockedPageIds(userId: string, pageIds: string[]): Promise<Set<string>>;
  /** Dürfen Antworten (Lückentext, Freitext ...) auf der Seite noch geändert werden? */
  answersOpen(page: { id: string }, userId: string): Promise<boolean>;
}

let gate: ExamGate | null = null;

export function setExamGate(value: ExamGate | null) {
  gate = value;
}

export class ExamLockedException extends ForbiddenException {
  constructor(readonly access: ExamAccess) {
    super({
      statusCode: 403,
      error: 'Forbidden',
      message:
        access.kind === 'waiting' ? EXAM_WAITING : access.kind === 'elsewhere' ? EXAM_ACTIVE : EXAM_CONTENT,
      lt4Exam: access,
    });
  }
}

export async function examAccessFor(
  page: { id: string; spaceId: string } | null | undefined,
  userId: string | null | undefined,
): Promise<ExamAccess | null> {
  if (!gate || !page?.id || !page.spaceId || !userId) return null;
  return gate.accessFor(userId, page);
}

/**
 * Wirft, wenn die Seite wegen einer Prüfung gesperrt ist. Die Prüfungsseite
 * selbst ist nur erlaubt, wo es ausdrücklich gewünscht ist (allowExamPage),
 * z. B. bereinigte Seitenansicht, Antworten speichern, Bilder.
 */
export async function assertExamView(
  page: { id: string; spaceId: string } | null | undefined,
  user: { id: string } | null | undefined,
  allowExamPage = false,
): Promise<ExamAccess | null> {
  const access = await examAccessFor(page, user?.id);
  if (!access) return null;
  if (access.kind === 'exam' && allowExamPage) return access;
  throw new ExamLockedException(access);
}

export async function isExamLocked(page: { id: string; spaceId: string }, userId: string): Promise<boolean> {
  return !!(await examAccessFor(page, userId));
}

/** Entfernt gesperrte Seiten aus einer Liste (z. B. Suchergebnisse). */
export async function filterExamLocked<T extends { id: string }>(
  items: T[],
  userId: string | undefined,
): Promise<T[]> {
  if (!gate || !userId || !items.length) return items;
  const locked = await gate.lockedPageIds(
    userId,
    items.map((i) => i.id),
  );
  return locked.size ? items.filter((i) => !locked.has(i.id)) : items;
}

export async function examAnswersOpen(page: { id: string }, userId: string): Promise<boolean> {
  if (!gate || !page?.id || !userId) return true;
  return gate.answersOpen(page, userId);
}

/** Wirft, wenn die Prüfung für die Person schon abgegeben bzw. vorbei ist. */
export async function assertExamAnswersOpen(page: { id: string }, user: { id: string }): Promise<void> {
  if (!(await examAnswersOpen(page, user.id))) {
    throw new ForbiddenException(EXAM_ANSWERS_LOCKED);
  }
}
