// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import type { VoiceStatus } from "@docmost/editor-ext";

export type VoiceScope = "person" | "group";
export type GroupRef = { id: string; name: string };

export interface IVoiceAnswer {
  voiceId: string;
  scopeKey: string;
  hasAudio: boolean;
  mimeType: string | null;
  fileSize: number | null;
  durationMs: number | null;
  attempts: number;
  status: VoiceStatus;
  submittedAt: string | null;
  points: number | null;
  maxPoints: number | null;
  feedback: string | null;
  gradedAt: string | null;
  gradedByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
}

export interface IVoiceResultRow extends IVoiceAnswer {
  kind: VoiceScope;
  label: string | null;
  avatarUrl: string | null;
}

export interface IVoiceResults {
  found: boolean;
  mode: VoiceScope;
  title: string;
  question: string;
  promptText: string;
  promptLang: string;
  sampleSolution: string;
  maxPoints: number;
  rows: IVoiceResultRow[];
  missing: { id: string; name: string | null }[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyVoiceAnswers = (pageId: string) =>
  post<{ canEdit: boolean; groups: GroupRef[]; toGrade: Record<string, number>; items: IVoiceAnswer[] }>(
    "/voice/mine",
    { pageId },
  );

export async function uploadVoiceAnswer(data: {
  pageId: string;
  voiceId: string;
  scope: VoiceScope;
  groupId?: string | null;
  durationMs: number;
  blob: Blob;
  mimeType: string;
  onProgress?: (percent: number) => void;
}) {
  const form = new FormData();
  // Felder vor der Datei, damit der Server sie beim Lesen schon kennt
  form.append("pageId", data.pageId);
  form.append("voiceId", data.voiceId);
  form.append("scope", data.scope);
  if (data.groupId) form.append("groupId", data.groupId);
  form.append("durationMs", String(Math.round(data.durationMs)));
  const ext = data.mimeType.includes("mp4") ? "m4a" : data.mimeType.includes("ogg") ? "ogg" : "webm";
  form.append("file", new File([data.blob], `aufnahme.${ext}`, { type: data.mimeType.split(";")[0] }));
  const req = await api.post<IVoiceAnswer>("/voice/upload", form, {
    headers: { "Content-Type": "multipart/form-data" },
    onUploadProgress: (e) => {
      if (data.onProgress && e.total) data.onProgress(Math.round((e.loaded / e.total) * 100));
    },
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("lt4:answers-saved", { detail: { pageId: data.pageId } }));
  }
  return req.data;
}

type ScopeRef = { pageId: string; voiceId: string; scope: VoiceScope; groupId?: string | null };

export const submitVoiceAnswer = (data: ScopeRef) => post<IVoiceAnswer>("/voice/submit", data);
export const withdrawVoiceAnswer = (data: ScopeRef) => post<IVoiceAnswer>("/voice/withdraw", data);
export const discardVoiceAnswer = (data: ScopeRef) => post<IVoiceAnswer | null>("/voice/discard", data);

export const gradeVoiceAnswer = (data: {
  pageId: string;
  voiceId: string;
  scopeKey: string;
  action: "grade" | "return" | "reopen" | "comment";
  points?: number | null;
  feedback?: string | null;
  notify?: boolean;
}) => post<IVoiceAnswer>("/voice/grade", data);

export const resetVoiceAnswer = (data: { pageId: string; voiceId: string; scopeKey: string }) =>
  post<{ success: boolean }>("/voice/reset", data);

export const getVoiceResults = (pageId: string, voiceId: string) =>
  post<IVoiceResults>("/voice/results", { pageId, voiceId });

/** Adresse der Audiodatei (Cookie-Anmeldung, darum direkt als <audio src>). */
export function voiceAudioUrl(pageId: string, voiceId: string, scopeKey: string, version?: string | null) {
  const q = new URLSearchParams({ pageId, voiceId, scopeKey });
  if (version) q.set("v", String(new Date(version).getTime() || version));
  return `/api/voice/audio?${q.toString()}`;
}

export const voiceMineKey = (pageId: string) => ["lt4-voice-mine", pageId];
export const voiceResultsKey = (pageId: string, voiceId: string) => ["lt4-voice-results", pageId, voiceId];

export function readLocalGroup(voiceId: string): string | null {
  try {
    return localStorage.getItem(`lt4-voice-group:${voiceId}`);
  } catch {
    return null;
  }
}

export function writeLocalGroup(voiceId: string, groupId: string) {
  try {
    localStorage.setItem(`lt4-voice-group:${voiceId}`, groupId);
  } catch {
    /* egal */
  }
}

export const VOICE_STATUS_INFO: Record<VoiceStatus, { label: string; color: string }> = {
  draft: { label: "Not handed in", color: "gray" },
  submitted: { label: "Submitted", color: "blue" },
  returned: { label: "In revision", color: "orange" },
  graded: { label: "Graded", color: "green" },
};
