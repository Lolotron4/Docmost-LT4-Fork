// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import type { PollChoices } from "@docmost/editor-ext";
import type { PollResultsData } from "./poll-body";

export interface IPollState {
  pollId: string;
  closed: boolean;
  canVote: boolean;
  blockedReason: "closed" | "group" | "voted" | null;
  myVote: { choices: PollChoices; updatedAt: string } | null;
  voters: number | null;
  resultsVisible: boolean;
  results: PollResultsData | null;
  /** Nur für Bearbeitende; null bei anonymen Umfragen */
  missing: { id: string; name: string | null }[] | null;
  missingCount: number | null;
}

export interface IPollPageState {
  canEdit: boolean;
  polls: Record<string, IPollState>;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const pollStateKey = (pageId: string) => ["lt4-poll-state", pageId];

export const getPollState = (pageId: string) =>
  post<IPollPageState>("/polls/state", { pageId });

export const votePoll = (data: {
  pageId: string;
  pollId: string;
  choices: PollChoices;
}) => post<{ success: boolean; choices: PollChoices }>("/polls/vote", data);

export const retractPollVote = (data: { pageId: string; pollId: string }) =>
  post<{ success: boolean }>("/polls/retract", data);

export const resetPollVotes = (data: { pageId: string; pollId: string }) =>
  post<{ success: boolean; deleted: number }>("/polls/reset", data);

export const notifyPollClosed = (data: {
  pageId: string;
  pollId: string;
  question?: string;
}) => post<{ success: boolean }>("/polls/closed", data);
