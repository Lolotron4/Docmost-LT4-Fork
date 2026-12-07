// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: Server-Aufrufe, Typen und Abfragen.
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api-client";
import { queryClient } from "@/main.tsx";

export type LearningPathRuleType = "open" | "done" | "answered" | "score";

export interface ILearningPathRule {
  type: LearningPathRuleType;
  minPercent?: number;
}

export interface ILearningPathSettings {
  defaultRule: ILearningPathRule;
  steps: Record<string, ILearningPathRule>;
  includeWriters: boolean;
}

export interface IStepStats {
  blocks: number;
  answered: number;
  pending: number;
  points: number;
  maxPoints: number;
  percent: number | null;
}

export interface ILearningPathStep {
  pageId: string;
  slugId: string;
  title: string | null;
  icon: string | null;
  rule: ILearningPathRule;
  tasks: number;
  unlocked: boolean;
  passed: boolean;
  conditionMet: boolean;
  fallbackToDone: boolean;
  override: boolean;
  done: boolean;
  stats: IStepStats | null;
}

export interface ILearningPathPageState {
  path: null | {
    id: string;
    enabled: boolean;
    includeWriters: boolean;
    parent: { id: string; slugId: string | null; title: string | null; icon: string | null };
    steps: ILearningPathStep[];
  };
  role?: "start" | "step" | "sub";
  currentStepPageId?: string | null;
  locked?: boolean;
  exempt?: boolean;
  canManage?: boolean;
}

export interface ILearningPathConfig {
  path: null | { id: string; enabled: boolean; settings: ILearningPathSettings };
  steps: {
    pageId: string;
    slugId: string;
    title: string | null;
    icon: string | null;
    tasks: number;
    maxPoints: number;
  }[];
}

export interface ILearningPathProgress {
  path: { id: string; parentPageId: string; enabled: boolean };
  steps: ILearningPathStep[];
  people: {
    id: string;
    name: string;
    avatarUrl: string | null;
    steps: {
      pageId: string;
      unlocked: boolean;
      passed: boolean;
      override: boolean;
      done: boolean;
      stats: IStepStats | null;
    }[];
  }[];
}

export const LEARNING_PATH_LOCKED = "LT4_LEARNING_PATH_LOCKED";

export const getLearningPathPageState = (pageId: string) =>
  api.post<ILearningPathPageState>("/learning-paths/page-state", { pageId }) as unknown as Promise<ILearningPathPageState>;

export const getLearningPathSpaceState = (spaceId: string) =>
  api.post("/learning-paths/space-state", { spaceId }) as unknown as Promise<{
    locked: string[];
    passed: string[];
    parents: string[];
  }>;

export const getLearningPathConfig = (pageId: string) =>
  api.post("/learning-paths/config", { pageId }) as unknown as Promise<ILearningPathConfig>;

export const saveLearningPath = (data: { pageId: string; enabled?: boolean; settings: ILearningPathSettings }) =>
  api.post("/learning-paths/save", data) as unknown as Promise<ILearningPathConfig>;

export const deleteLearningPath = (pageId: string) => api.post("/learning-paths/delete", { pageId });

export const setLearningPathDone = (pageId: string, done: boolean) =>
  api.post("/learning-paths/done", { pageId, done }) as unknown as Promise<ILearningPathPageState>;

export const getLearningPathProgress = (pathId: string) =>
  api.post("/learning-paths/progress", { pathId }) as unknown as Promise<ILearningPathProgress>;

export const setLearningPathUnlock = (data: { pathId: string; pageId: string; userId: string; unlocked: boolean }) =>
  api.post("/learning-paths/unlock", data);

export const resetLearningPath = (data: { pathId: string; userId?: string }) =>
  api.post("/learning-paths/reset", data);

export const PAGE_STATE_KEY = "lt4-learning-path-page";
export const SPACE_STATE_KEY = "lt4-learning-path-space";
export const PROGRESS_KEY = "lt4-learning-path-progress";

export function useLearningPathPageState(pageId?: string, poll = false) {
  return useQuery({
    queryKey: [PAGE_STATE_KEY, pageId],
    queryFn: () => getLearningPathPageState(pageId!),
    enabled: !!pageId,
    staleTime: 5_000,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: poll ? 8_000 : false,
  });
}

export function useLearningPathSpaceState(spaceId?: string) {
  return useQuery({
    queryKey: [SPACE_STATE_KEY, spaceId],
    queryFn: () => getLearningPathSpaceState(spaceId!),
    enabled: !!spaceId,
    staleTime: 15_000,
    retry: false,
    refetchInterval: 30_000,
  });
}

/** Nach jeder Änderung: Zustand neu laden und gesperrte Seiten erneut versuchen. */
export function invalidateLearningPaths() {
  queryClient.invalidateQueries({ queryKey: [PAGE_STATE_KEY] });
  queryClient.invalidateQueries({ queryKey: [SPACE_STATE_KEY] });
  queryClient.invalidateQueries({ queryKey: [PROGRESS_KEY] });
}

export function isLearningPathLockedError(error: any): boolean {
  return (
    error?.response?.status === 403 &&
    error?.response?.data?.message === LEARNING_PATH_LOCKED
  );
}

export function errorMessage(err: any): string {
  const msg = err?.response?.data?.message ?? err?.message;
  return Array.isArray(msg) ? msg.join(", ") : String(msg ?? "Error");
}

export function formatPercent(p: number | null | undefined): string {
  if (p === null || p === undefined) return "–";
  return `${Math.round(p)} %`;
}
