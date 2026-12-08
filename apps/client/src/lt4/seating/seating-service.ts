// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import type { AttendanceRecord } from "@docmost/editor-ext";
import type { AttendanceMarkEntry, SeatingBackend, SeatingDayState } from "./seating-types";
import { getClozeGroups } from "../cloze/cloze-service";

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

/** Anwesenheit auf dem Server (/api/seating/*). */
export function serverSeatingBackend(pageId: string, seatingId: string): SeatingBackend {
  return {
    available: true,
    loadDay: (date) => post<SeatingDayState>("/seating/state", { pageId, seatingId, date }),
    mark: async (date, entries: AttendanceMarkEntry[]) =>
      (
        await post<{ records: AttendanceRecord[] }>("/seating/mark", {
          pageId,
          seatingId,
          date,
          entries,
        })
      ).records,
    loadAll: async (range) =>
      (
        await post<{ records: AttendanceRecord[] }>("/seating/summary", {
          pageId,
          seatingId,
          ...(range?.from ? { from: range.from } : {}),
          ...(range?.to ? { to: range.to } : {}),
        })
      ).records,
    reset: async () => {
      await post("/seating/reset", { pageId, seatingId });
    },
    loadGroups: () => getClozeGroups(),
    loadGroupMembers: (groupId) =>
      post<{ userId: string; name: string }[]>("/seating/group-members", { pageId, groupId }),
  };
}

/** Ohne Anmeldung (Gastlink) oder ohne Seite: keine Anwesenheit. */
export const offlineSeatingBackend = (hint?: string): SeatingBackend => ({
  available: false,
  unavailableHint: hint,
  loadDay: async () => ({ canRecord: false, records: [], own: null }),
  mark: async () => [],
  loadAll: async () => [],
  reset: async () => {},
});
