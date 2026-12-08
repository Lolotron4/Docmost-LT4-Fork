// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Prüfungsmodus: Server-Aufrufe, Typen und Abfragen.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api-client";
import { queryClient } from "@/main.tsx";

export type ExamLockScope = "none" | "space" | "workspace";
export type ExamStatus = "draft" | "scheduled" | "running" | "ended" | "released";
export type ExamPhase = "waiting" | "active" | "done" | "released";

export interface IExamSettings {
  durationMin: number;
  lockScope: ExamLockScope;
  includeWriters: boolean;
  instructions: string;
}

export interface IExam {
  id: string;
  pageId: string;
  status: ExamStatus;
  settings: IExamSettings;
  startsAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  releasedAt: string | null;
}

export interface IExamStats {
  blocks: number;
  answered: number;
  pending: number;
  points: number;
  maxPoints: number;
  percent: number | null;
}

export interface IExamAttempt {
  phase: ExamPhase;
  startedAt: string | null;
  submittedAt: string | null;
  submitKind: "manual" | "time" | "teacher" | null;
  extraMinutes: number;
  endsAt: string | null;
  remainingMs: number | null;
}

export interface IExamPageState {
  exam: IExam | null;
  role?: "teacher" | "participant";
  canManage?: boolean;
  canCreate?: boolean;
  me?: IExamAttempt;
  result?: (IExamStats & { grade: string | null }) | null;
  parentExam?: { pageId: string; status: ExamStatus };
  serverNow: string;
}

export interface IExamConfig {
  exam: IExam | null;
  tasks: { count: number; maxPoints: number; ungraded: number; types: string[] };
}

export interface IExamOverview {
  exam: IExam;
  serverNow: string;
  tasks: { count: number; maxPoints: number };
  scale: { label: string; min: number }[];
  people: (IExamAttempt & {
    id: string;
    name: string;
    avatarUrl: string | null;
    stats: IExamStats;
    grade: string | null;
  })[];
}

export interface IMyActiveExams {
  exams: {
    examId: string;
    pageId: string;
    slugId: string;
    title: string | null;
    spaceSlug: string;
    lockScope: ExamLockScope;
    endsAt: string | null;
  }[];
  serverNow: string;
}

export const EXAM_WAITING = "LT4_EXAM_WAITING";
export const EXAM_ACTIVE = "LT4_EXAM_ACTIVE";
export const EXAM_CONTENT = "LT4_EXAM_CONTENT";
export const EXAM_ANSWERS_LOCKED = "LT4_EXAM_ANSWERS_LOCKED";

export interface IExamLockInfo {
  kind: "waiting" | "elsewhere" | "exam";
  examId: string;
  examPageId: string;
  startsAt?: string | null;
  subpage?: boolean;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getExamPageState = (pageId: string) => post<IExamPageState>("/exams/page-state", { pageId });
export const getMyActiveExams = () => post<IMyActiveExams>("/exams/my-active", {});
export const getExamConfig = (pageId: string) => post<IExamConfig>("/exams/config", { pageId });
export const saveExam = (pageId: string, settings: IExamSettings) =>
  post<IExamConfig>("/exams/save", { pageId, settings });
export const startExam = (pageId: string, startsAt?: string | null) =>
  post<IExamConfig>("/exams/start", { pageId, startsAt: startsAt ?? null });
export const unscheduleExam = (pageId: string) => post<IExamConfig>("/exams/unschedule", { pageId });
export const extendExam = (pageId: string, minutes: number) => post<IExamConfig>("/exams/extend", { pageId, minutes });
export const endExam = (pageId: string) => post<IExamConfig>("/exams/end", { pageId });
export const releaseExam = (pageId: string, released: boolean) =>
  post<IExamConfig>("/exams/release", { pageId, released });
export const resetExam = (pageId: string, deleteAnswers: boolean) =>
  post<IExamConfig>("/exams/reset", { pageId, deleteAnswers });
export const deleteExam = (pageId: string) => post<{ ok: boolean }>("/exams/delete", { pageId });
export const submitExam = (pageId: string) => post<IExamPageState>("/exams/submit", { pageId });
export const getExamOverview = (pageId: string) => post<IExamOverview>("/exams/overview", { pageId });
export const examPersonAction = (data: {
  pageId: string;
  userId: string;
  action: "extra" | "reopen" | "submit";
  minutes?: number;
}) => post<{ ok: boolean }>("/exams/person", data);

export const EXAM_STATE_KEY = "lt4-exam-page";
export const EXAM_OVERVIEW_KEY = "lt4-exam-overview";
export const EXAM_ACTIVE_KEY = "lt4-exam-active";

export function useExamPageState(pageId?: string, pollMs: number | false = false) {
  return useQuery({
    queryKey: [EXAM_STATE_KEY, pageId],
    queryFn: () => getExamPageState(pageId!),
    enabled: !!pageId,
    staleTime: 3_000,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: pollMs,
  });
}

export function invalidateExams() {
  queryClient.invalidateQueries({ queryKey: [EXAM_STATE_KEY] });
  queryClient.invalidateQueries({ queryKey: [EXAM_OVERVIEW_KEY] });
  queryClient.invalidateQueries({ queryKey: [EXAM_ACTIVE_KEY] });
  queryClient.invalidateQueries({ queryKey: ["pages"] });
}

export function examError(error: any): IExamLockInfo | null {
  const data = error?.response?.data;
  if (error?.response?.status !== 403) return null;
  if (![EXAM_WAITING, EXAM_ACTIVE, EXAM_CONTENT].includes(data?.message)) return null;
  return (data?.lt4Exam as IExamLockInfo) ?? { kind: "waiting", examId: "", examPageId: "" };
}

export function errorMessage(err: any): string {
  const msg = err?.response?.data?.message ?? err?.message;
  return Array.isArray(msg) ? msg.join(", ") : String(msg ?? "Error");
}

/** Abstand zwischen Server- und Geräteuhr (Server minus Gerät, in ms). */
export function clockOffset(serverNow?: string | null): number {
  if (!serverNow) return 0;
  const s = new Date(serverNow).getTime();
  return Number.isFinite(s) ? s - Date.now() : 0;
}

/** Restzeit bis "endsAt" (Serverzeit), sekündlich aktualisiert. */
export function useCountdown(endsAt?: string | null, serverNow?: string | null) {
  const offset = useRef(0);
  useEffect(() => {
    offset.current = clockOffset(serverNow);
  }, [serverNow]);
  const calc = () => (endsAt ? Math.max(0, new Date(endsAt).getTime() - (Date.now() + offset.current)) : null);
  const [left, setLeft] = useState<number | null>(calc);
  useEffect(() => {
    setLeft(calc());
    if (!endsAt) return;
    const id = window.setInterval(() => setLeft(calc()), 1000);
    return () => window.clearInterval(id);
  }, [endsAt, serverNow]);
  return left;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "–";
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatPercent(p: number | null | undefined): string {
  if (p === null || p === undefined) return "–";
  return `${Math.round(p)} %`;
}

export function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}
