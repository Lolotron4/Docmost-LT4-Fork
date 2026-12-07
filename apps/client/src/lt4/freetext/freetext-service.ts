// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import type { FreetextStatus } from "@docmost/editor-ext";

export type FreetextScope = "person" | "group";
export type GroupRef = { id: string; name: string };

export interface IFreetextAnswer {
  freetextId: string;
  scopeKey: string;
  answer: string;
  status: FreetextStatus;
  submittedAt: string | null;
  points: number | null;
  maxPoints: number | null;
  feedback: string | null;
  gradedAt: string | null;
  gradedByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
}

export interface IFreetextResultRow extends IFreetextAnswer {
  kind: FreetextScope;
  label: string | null;
  avatarUrl: string | null;
  words: number;
}

export interface IFreetextResults {
  found: boolean;
  mode: FreetextScope;
  title: string;
  question: string;
  sampleSolution: string;
  maxPoints: number;
  rows: IFreetextResultRow[];
  missing: { id: string; name: string | null }[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyFreetextAnswers = (pageId: string) =>
  post<{
    canEdit: boolean;
    groups: GroupRef[];
    toGrade: Record<string, number>;
    items: IFreetextAnswer[];
  }>("/freetext/mine", {
    pageId,
  });

export const saveFreetextAnswer = (data: {
  pageId: string;
  freetextId: string;
  scope: FreetextScope;
  groupId?: string | null;
  answer: string;
  submit?: boolean;
}) =>
  post<IFreetextAnswer>("/freetext/save", data).then((r) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("lt4:answers-saved", { detail: { pageId: data.pageId } }));
    }
    return r;
  });

export const withdrawFreetextAnswer = (data: {
  pageId: string;
  freetextId: string;
  scope: FreetextScope;
  groupId?: string | null;
}) => post<IFreetextAnswer>("/freetext/withdraw", data);

export const gradeFreetextAnswer = (data: {
  pageId: string;
  freetextId: string;
  scopeKey: string;
  action: "grade" | "return" | "reopen" | "comment";
  points?: number | null;
  feedback?: string | null;
  notify?: boolean;
}) => post<IFreetextAnswer>("/freetext/grade", data);

export const resetFreetextAnswer = (data: { pageId: string; freetextId: string; scopeKey: string }) =>
  post<{ success: boolean }>("/freetext/reset", data);

export const getFreetextResults = (pageId: string, freetextId: string) =>
  post<IFreetextResults>("/freetext/results", { pageId, freetextId });

export const freetextMineKey = (pageId: string) => ["lt4-freetext-mine", pageId];
export const freetextResultsKey = (pageId: string, freetextId: string) => [
  "lt4-freetext-results",
  pageId,
  freetextId,
];

/** Lokaler Entwurf (Gastlinks, offline, ohne Anmeldung, oder als Sicherung). */
const localKey = (pageId: string | null, scope: string) => `lt4-freetext:${pageId || "local"}:${scope}`;

export function readLocalDraft(pageId: string | null, scope: string): string | null {
  try {
    return localStorage.getItem(localKey(pageId, scope));
  } catch {
    return null;
  }
}

export function writeLocalDraft(pageId: string | null, scope: string, text: string | null) {
  try {
    if (text === null) localStorage.removeItem(localKey(pageId, scope));
    else localStorage.setItem(localKey(pageId, scope), text);
  } catch {
    /* Speicher gesperrt (privates Fenster) */
  }
}

export function readLocalGroup(freetextId: string): string | null {
  try {
    return localStorage.getItem(`lt4-freetext-group:${freetextId}`);
  } catch {
    return null;
  }
}

export function writeLocalGroup(freetextId: string, groupId: string) {
  try {
    localStorage.setItem(`lt4-freetext-group:${freetextId}`, groupId);
  } catch {
    /* egal */
  }
}

/** Status-Anzeige (Übersetzungsschlüssel + Farbe) */
export const FREETEXT_STATUS_INFO: Record<FreetextStatus, { label: string; color: string }> = {
  draft: { label: "Draft", color: "gray" },
  submitted: { label: "Submitted", color: "blue" },
  returned: { label: "In revision", color: "orange" },
  graded: { label: "Graded", color: "green" },
};
