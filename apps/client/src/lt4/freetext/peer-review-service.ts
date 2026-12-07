// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import type { PeerCriterion, PeerReviewStatus, PeerVisibility } from "@docmost/editor-ext";

export interface IPeerAssignment {
  id: string;
  freetextId: string;
  reviewerKey: string;
  /** "Antwort 1", "Antwort 2" ... */
  number: number;
  /** nur wenn nicht anonym */
  targetName: string | null;
  answer: string;
  status: PeerReviewStatus;
  ratings: Record<string, number>;
  praise: string;
  tip: string;
  submittedAt: string | null;
  updatedByName: string | null;
}

export interface IPeerReceivedReview {
  id: string;
  ratings: Record<string, number>;
  praise: string;
  tip: string;
  reviewerName: string | null;
  submittedAt: string | null;
}

export interface IPeerReceived {
  freetextId: string;
  targetKey: string;
  total: number;
  submitted: number;
  visible: boolean;
  waitingFor: "own" | "release" | null;
  reviews: IPeerReceivedReview[];
}

export interface IPeerOverviewReview {
  id: string;
  reviewerKey: string;
  reviewerLabel: string | null;
  targetKey: string;
  targetLabel: string | null;
  status: PeerReviewStatus;
  ratings: Record<string, number>;
  praise: string;
  tip: string;
  hidden: boolean;
  submittedAt: string | null;
  updatedAt: string;
  updatedByName: string | null;
  answer: string;
}

export interface IPeerOverview {
  found: boolean;
  enabled: boolean;
  title: string;
  mode: "person" | "group";
  count: number;
  criteria: PeerCriterion[];
  anonymous: boolean;
  visibility: PeerVisibility;
  distributedAt: string | null;
  released: boolean;
  stillWriting: number;
  participants: { key: string; label: string | null; avatarUrl: string | null; status: string }[];
  reviews: IPeerOverviewReview[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyPeerReviews = (pageId: string) =>
  post<{ assignments: IPeerAssignment[]; received: IPeerReceived[] }>("/peer-review/mine", { pageId });

export const savePeerReview = (data: {
  pageId: string;
  reviewId: string;
  ratings: Record<string, number>;
  praise: string;
  tip: string;
  submit?: boolean;
}) => post<{ id: string; status: PeerReviewStatus }>("/peer-review/save", data);

export const getPeerOverview = (pageId: string, freetextId: string) =>
  post<IPeerOverview>("/peer-review/overview", { pageId, freetextId });

export const distributePeerReviews = (data: { pageId: string; freetextId: string; reset?: boolean }) =>
  post<{ created: number; participants: number }>("/peer-review/distribute", data);

export const assignPeerReview = (data: {
  pageId: string;
  freetextId: string;
  reviewerKey: string;
  targetKey: string;
}) => post<{ success: boolean; created: boolean }>("/peer-review/assign", data);

export const moderatePeerReview = (data: {
  pageId: string;
  reviewId: string;
  action: "hide" | "show" | "reopen" | "delete";
}) => post<{ success: boolean }>("/peer-review/moderate", data);

export const releasePeerReviews = (data: { pageId: string; freetextId: string; released: boolean }) =>
  post<{ released: boolean }>("/peer-review/release", data);

export const peerMineKey = (pageId: string) => ["lt4-peer-mine", pageId];
export const peerOverviewKey = (pageId: string, freetextId: string) => [
  "lt4-peer-overview",
  pageId,
  freetextId,
];
