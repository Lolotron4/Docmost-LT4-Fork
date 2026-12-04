// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import {
  type FlashcardProgress,
  type FlashcardStats,
  normalizeFlashcardProgress,
} from "@docmost/editor-ext";

export interface IFlashcardsMine {
  deckId: string;
  progress: FlashcardProgress;
  sessions: number;
  lastStudiedAt: string | null;
  updatedAt: string;
}

export interface IFlashcardsPerson extends FlashcardStats {
  userId: string;
  name: string | null;
  avatarUrl: string | null;
  sessions: number;
  lastStudiedAt: string | null;
}

export interface IFlashcardsCardStats {
  key: string;
  front: string;
  back: string;
  reverse: boolean;
  wrong: number;
  reviews: number;
  learners: number;
}

export interface IFlashcardsResults {
  found: boolean;
  title: string;
  total: number;
  people: IFlashcardsPerson[];
  cards: IFlashcardsCardStats[];
  missing: { id: string; name: string | null }[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyFlashcards = (pageId: string) =>
  post<{ canEdit: boolean; items: IFlashcardsMine[] }>("/flashcards/mine", { pageId });

export const saveFlashcards = (data: {
  pageId: string;
  deckId: string;
  progress: FlashcardProgress;
  sessionDone?: boolean;
}) => post<IFlashcardsMine>("/flashcards/save", data);

export const resetFlashcards = (data: { pageId: string; deckId: string; userId?: string | null }) =>
  post<{ success: boolean }>("/flashcards/reset", data);

export const getFlashcardsResults = (pageId: string, deckId: string) =>
  post<IFlashcardsResults>("/flashcards/results", { pageId, deckId });

export const flashcardsMineKey = (pageId: string) => ["lt4-flashcards-mine", pageId];
export const flashcardsResultsKey = (pageId: string, deckId: string) => [
  "lt4-flashcards-results",
  pageId,
  deckId,
];

/**
 * Lokale Kopie des Lernstands (offline, Gastlinks, ohne Anmeldung). Wird beim
 * nächsten Laden mit dem Server zusammengeführt.
 */
const localKey = (pageId: string | null, deckId: string, userId: string) =>
  `lt4-flashcards:${pageId || "local"}:${deckId}:${userId}`;

export function readLocalProgress(pageId: string | null, deckId: string, userId: string): FlashcardProgress {
  try {
    return normalizeFlashcardProgress(localStorage.getItem(localKey(pageId, deckId, userId)) || "{}");
  } catch {
    return {};
  }
}

export function writeLocalProgress(
  pageId: string | null,
  deckId: string,
  userId: string,
  progress: FlashcardProgress | null,
) {
  try {
    if (!progress) localStorage.removeItem(localKey(pageId, deckId, userId));
    else localStorage.setItem(localKey(pageId, deckId, userId), JSON.stringify(progress));
  } catch {
    /* Speicher gesperrt (privates Fenster) – dann eben nur im Speicher */
  }
}
