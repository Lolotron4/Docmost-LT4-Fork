// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Peer-Feedback für Freitext-Aufgaben: Lernende bewerten abgegebene Antworten
 * anderer nach Kriterien (1–5 Sterne) und schreiben "Das ist gelungen" und
 * "Tipp". Die Lehrkraft verteilt die Zuordnungen und sieht alle Bewertungen.
 * Hilfsfunktionen für Editor (Web + App) und Server.
 */

export type PeerCriterion = { id: string; label: string };

/** Wann Lernende das Feedback zu ihrer eigenen Antwort sehen */
export type PeerVisibility = 'immediately' | 'afterOwn' | 'released';
export const PEER_VISIBILITIES: PeerVisibility[] = ['immediately', 'afterOwn', 'released'];

export type PeerReviewStatus = 'open' | 'draft' | 'submitted';

export const PEER_RATING_MAX = 5;
export const PEER_MAX_CRITERIA = 8;
export const PEER_MAX_CRITERION_LENGTH = 120;
export const PEER_MAX_TEXT_LENGTH = 3000;
export const PEER_MAX_COUNT = 5;

export const DEFAULT_PEER_CRITERIA_LABELS = [
  'Inhalt: richtig und vollständig',
  'Verständlich und gut gegliedert',
  'Sprache und Rechtschreibung',
];

export function createPeerCriterionId() {
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}

export function defaultPeerCriteria(labels = DEFAULT_PEER_CRITERIA_LABELS): PeerCriterion[] {
  return labels.map((label) => ({ id: createPeerCriterionId(), label }));
}

/** Kriterien aus Attribut (Array oder JSON-Text) säubern. */
export function normalizePeerCriteria(raw: unknown): PeerCriterion[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: PeerCriterion[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String((item as any).id ?? '').trim().slice(0, 32);
    const label = String((item as any).label ?? '').trim().slice(0, PEER_MAX_CRITERION_LENGTH);
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label });
    if (out.length >= PEER_MAX_CRITERIA) break;
  }
  return out;
}

/** Anzahl Bewertungen pro Person (1–5, Standard 2). */
export function normalizePeerCount(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return 2;
  return Math.min(n, PEER_MAX_COUNT);
}

export function normalizePeerVisibility(value: unknown): PeerVisibility {
  return PEER_VISIBILITIES.includes(value as PeerVisibility) ? (value as PeerVisibility) : 'afterOwn';
}

/** Sterne pro Kriterium: nur bekannte Kriterien, ganze Zahlen 1–5. */
export function normalizePeerRatings(
  raw: unknown,
  criteria: PeerCriterion[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const c of criteria) {
    const v = Math.round(Number((raw as any)[c.id]));
    if (Number.isFinite(v) && v >= 1 && v <= PEER_RATING_MAX) out[c.id] = v;
  }
  return out;
}

/** Vollständig = alle Kriterien bewertet (ohne Kriterien: Text nötig). */
export function peerReviewComplete(
  ratings: Record<string, number>,
  criteria: PeerCriterion[],
  praise: string,
  tip: string,
): boolean {
  if (criteria.length) return criteria.every((c) => ratings[c.id] >= 1);
  return !!(praise.trim() || tip.trim());
}

/** Durchschnitt je Kriterium über mehrere Bewertungen (null = keine). */
export function peerAverages(
  reviews: { ratings: Record<string, number> | null | undefined }[],
  criteria: PeerCriterion[],
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const c of criteria) {
    const values = reviews
      .map((r) => r.ratings?.[c.id])
      .filter((v): v is number => typeof v === 'number' && v >= 1);
    out[c.id] = values.length
      ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10
      : null;
  }
  return out;
}

/** Gesamtdurchschnitt über alle Kriterien (null = keine Sterne). */
export function peerOverall(averages: Record<string, number | null>): number | null {
  const values = Object.values(averages).filter((v): v is number => typeof v === 'number');
  if (!values.length) return null;
  return Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10;
}

/** Darf die Person das Feedback zu ihrer Antwort schon sehen? */
export function peerFeedbackVisible(
  visibility: PeerVisibility,
  opts: { released: boolean; ownOpen: number },
): boolean {
  if (visibility === 'immediately') return true;
  if (visibility === 'released') return opts.released;
  return opts.ownOpen === 0;
}

/**
 * Zuordnungen verteilen: Jede teilnehmende Person/Gruppe bewertet `count`
 * andere, und jede Antwort bekommt möglichst gleich viele Bewertungen.
 * Bestehende Paare bleiben erhalten (für Nachzügler); niemand bewertet sich
 * selbst oder dieselbe Antwort zweimal.
 *
 * @returns nur die NEUEN Paare
 */
export function distributePeerReviews(
  participants: string[],
  existing: { reviewer: string; target: string }[],
  count: number,
  random: () => number = Math.random,
): { reviewer: string; target: string }[] {
  const people = Array.from(new Set(participants));
  const want = Math.min(normalizePeerCount(count), Math.max(people.length - 1, 0));
  if (want <= 0) return [];
  const inPeople = new Set(people);
  const given = new Map<string, Set<string>>();
  const received = new Map<string, number>();
  for (const p of people) {
    given.set(p, new Set());
    received.set(p, 0);
  }
  for (const e of existing) {
    if (!inPeople.has(e.reviewer) || !inPeople.has(e.target)) continue;
    given.get(e.reviewer)!.add(e.target);
    received.set(e.target, (received.get(e.target) ?? 0) + 1);
  }
  // Zufällige Reihenfolge, damit nicht immer dieselben zusammenkommen
  const order = [...people];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const tieBreak = new Map(order.map((p, i) => [p, i]));
  const result: { reviewer: string; target: string }[] = [];
  // Runde für Runde je eine Zuordnung pro Person, damit alle gleich behandelt werden
  for (let round = 0; round < want; round++) {
    for (const reviewer of order) {
      const mine = given.get(reviewer)!;
      if (mine.size >= want) continue;
      let best: string | null = null;
      for (const target of order) {
        if (target === reviewer || mine.has(target)) continue;
        if (
          best === null ||
          received.get(target)! < received.get(best)! ||
          (received.get(target) === received.get(best) &&
            // gleichmäßig "im Kreis" weiter statt immer die Ersten
            ((tieBreak.get(target)! - tieBreak.get(reviewer)! + order.length) % order.length) <
              ((tieBreak.get(best)! - tieBreak.get(reviewer)! + order.length) % order.length))
        ) {
          best = target;
        }
      }
      if (best === null) continue;
      mine.add(best);
      received.set(best, received.get(best)! + 1);
      result.push({ reviewer, target: best });
    }
  }
  // Nachzügler: Antworten, die noch zu wenige Bewertungen haben, bekommen
  // zusätzliche Bewertende (wer bisher am wenigsten bewertet, zuerst).
  for (const target of order) {
    while (received.get(target)! < want) {
      let best: string | null = null;
      for (const reviewer of order) {
        if (reviewer === target || given.get(reviewer)!.has(target)) continue;
        if (best === null || given.get(reviewer)!.size < given.get(best)!.size) best = reviewer;
      }
      if (best === null) break;
      given.get(best)!.add(target);
      received.set(target, received.get(target)! + 1);
      result.push({ reviewer: best, target });
    }
  }
  return result;
}
