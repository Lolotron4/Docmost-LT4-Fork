// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";

export type ClozeScope = "person" | "group" | "all";
export type GroupRef = { id: string; name: string };

export interface IClozeMine {
  clozeId: string;
  scopeKey: string;
  updatedByName?: string | null;
  answers: string[];
  checkCount: number;
  lastCheckedAt: string | null;
  updatedAt: string;
}

export interface IClozeResultRow {
  scopeKey: string;
  kind: ClozeScope;
  label: string | null;
  avatarUrl: string | null;
  updatedByName: string | null;
  answers: string[];
  correct: number;
  total: number;
  filled: number;
  results: boolean[];
  checkCount: number;
  lastCheckedAt: string | null;
  updatedAt: string;
}

export interface IQuizQuestionStats {
  id: string;
  text: string;
  multiple: boolean;
  explanation: string;
  answered: number;
  options: { id: string; text: string; correct: boolean; count: number }[];
}

export interface IMatchingStats {
  kind: "pairs" | "categories" | "order";
  targets: { id: string; text: string }[];
  items: {
    id: string;
    text: string;
    targetId: string | null;
    position: number;
    answered: number;
    correct: number;
    /** Zuordnen: falsches Ziel; Reihenfolge: falsche Position (ab 1) */
    wrong: { targetId: string; count: number }[];
  }[];
}

export interface IClozeResults {
  found: boolean;
  /** "cloze" (Lückentext), "quiz" (Auswahlfragen) oder "matching"; null = Block nicht gefunden */
  blockType: "cloze" | "quiz" | "matching" | "plot" | "mathtask" | "chemeq" | "physcalc" | "molecule" | "circuit" | "network" | null;
  matching?: IMatchingStats | null;
  mode: string;
  title: string;
  gaps: string[][];
  questions: IQuizQuestionStats[];
  rows: IClozeResultRow[];
  missing: { id: string; name: string | null }[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyClozeAnswers = (pageId: string) =>
  post<{ canEdit: boolean; groups: GroupRef[]; items: IClozeMine[] }>("/cloze/mine", { pageId });

export const saveClozeAnswers = (data: {
  pageId: string;
  clozeId: string;
  scope: ClozeScope;
  groupId?: string | null;
  answers: string[];
  checked?: boolean;
}) =>
  post<IClozeMine>("/cloze/save", data).then((r) => {
    notifyAnswersSaved(data.pageId);
    return r;
  });

/** Meldet gespeicherte Antworten (z. B. für die Lernpfad-Leiste). */
export function notifyAnswersSaved(pageId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("lt4:answers-saved", { detail: { pageId } }));
}

export const resetClozeAnswers = (data: {
  pageId: string;
  clozeId: string;
  scope?: ClozeScope;
  groupId?: string | null;
  scopeKey?: string | null;
}) => post<{ success: boolean }>("/cloze/reset", data);

export const getClozeResults = (pageId: string, clozeId: string) =>
  post<IClozeResults>("/cloze/results", { pageId, clozeId });

export const getClozeGroups = () => post<GroupRef[]>("/cloze/groups");

export const clozeMineKey = (pageId: string) => ["lt4-cloze-mine", pageId];
export const clozeResultsKey = (pageId: string, clozeId: string) => [
  "lt4-cloze-results",
  pageId,
  clozeId,
];

/** Lokale Kopie (Gastlinks, offline, ohne Anmeldung). */
const localKey = (pageId: string | null, clozeId: string) =>
  `lt4-cloze:${pageId || "local"}:${clozeId}`;

export function readLocalAnswers(pageId: string | null, clozeId: string): string[] | null {
  try {
    const raw = localStorage.getItem(localKey(pageId, clozeId));
    const v = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : "")) : null;
  } catch {
    return null;
  }
}

export function writeLocalAnswers(pageId: string | null, clozeId: string, answers: string[] | null) {
  try {
    if (!answers) localStorage.removeItem(localKey(pageId, clozeId));
    else localStorage.setItem(localKey(pageId, clozeId), JSON.stringify(answers));
  } catch {
    /* Speicher gesperrt (privates Fenster) – dann eben nur im Speicher */
  }
}

/** Gewählte Gruppe pro Lückentext (wenn jemand in mehreren Gruppen ist). */
export function readLocalGroup(clozeId: string): string | null {
  try {
    return localStorage.getItem(`lt4-cloze-group:${clozeId}`);
  } catch {
    return null;
  }
}

export function writeLocalGroup(clozeId: string, groupId: string) {
  try {
    localStorage.setItem(`lt4-cloze-group:${clozeId}`, groupId);
  } catch {
    /* egal */
  }
}
