// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Schnittstelle zwischen dem Sitzplan-Block und dem Speicherort der
// Anwesenheit: Web-App -> Server (/api/seating/*), Client-App -> Gerät.
// Nur relative Importe: die Client-App bindet diese Dateien direkt ein.
import type { AttendanceRecord, AttendanceStatus } from "@docmost/editor-ext";

export interface AttendanceMarkEntry {
  personId: string;
  status: AttendanceStatus | null;
  note?: string | null;
}

export interface SeatingDayState {
  canRecord: boolean;
  records: AttendanceRecord[];
  /** Eigene Einträge für Lernende (falls erlaubt) */
  own: { personId: string; records: AttendanceRecord[] } | null;
}

export interface SeatingBackend {
  /** false = keine Anwesenheit möglich (z. B. Gastlink ohne Anmeldung) */
  available: boolean;
  /** Hinweis, warum keine Anwesenheit möglich ist */
  unavailableHint?: string;
  loadDay(date: string): Promise<SeatingDayState>;
  mark(date: string, entries: AttendanceMarkEntry[]): Promise<AttendanceRecord[]>;
  loadAll(range?: { from?: string; to?: string }): Promise<AttendanceRecord[]>;
  reset(): Promise<void>;
  /** Gruppen des Arbeitsbereichs (nur Web) */
  loadGroups?: () => Promise<{ id: string; name: string }[]>;
  loadGroupMembers?: (groupId: string) => Promise<{ userId: string; name: string }[]>;
}
