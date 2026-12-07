// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Lernpfade: Sperrprüfung für den Docmost-Kern.
//
// Der Kern (PageAccessService, Collaboration, Suche) ruft diese Funktionen
// auf, ohne den Lernpfad-Dienst per Dependency Injection zu kennen. Der
// Dienst meldet sich beim Start hier an (wie role-store). Ist kein Dienst
// angemeldet, ist nichts gesperrt.
import { ForbiddenException } from '@nestjs/common';

export const LEARNING_PATH_LOCKED = 'LT4_LEARNING_PATH_LOCKED';

export interface LearningPathLock {
  pathId: string;
  /** Startseite des Pfads */
  parentPageId: string;
  /** Gesperrter Schritt (die Seite selbst oder ihr Vorfahre) */
  stepPageId: string;
}

export interface LearningPathGate {
  /** Sperre für eine Seite und Person, null = offen */
  lockFor(userId: string, page: { id: string; spaceId: string }): Promise<LearningPathLock | null>;
  /** Welche der Seiten für die Person gesperrt sind */
  lockedPageIds(userId: string, pageIds: string[]): Promise<Set<string>>;
}

let gate: LearningPathGate | null = null;

export function setLearningPathGate(value: LearningPathGate | null) {
  gate = value;
}

export class LearningPathLockedException extends ForbiddenException {
  constructor(readonly lock: LearningPathLock) {
    super({
      statusCode: 403,
      error: 'Forbidden',
      message: LEARNING_PATH_LOCKED,
      lt4LearningPath: lock,
    });
  }
}

/** Wirft LearningPathLockedException, wenn die Seite im Lernpfad noch gesperrt ist. */
export async function assertLearningPathOpen(
  page: { id: string; spaceId: string } | null | undefined,
  user: { id: string } | null | undefined,
): Promise<void> {
  if (!gate || !page?.id || !page.spaceId || !user?.id) return;
  const lock = await gate.lockFor(user.id, page);
  if (lock) throw new LearningPathLockedException(lock);
}

export async function isLearningPathLocked(
  page: { id: string; spaceId: string },
  userId: string,
): Promise<boolean> {
  if (!gate) return false;
  return !!(await gate.lockFor(userId, page));
}

/** Entfernt gesperrte Seiten aus einer Liste (z. B. Suchergebnisse). */
export async function filterLearningPathLocked<T extends { id: string }>(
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
