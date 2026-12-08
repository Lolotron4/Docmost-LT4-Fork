// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Sitzplan & Anwesenheit (Knoten "seating") wie in der Web-Version. In der
// App gibt es keinen Server: die Anwesenheit liegt nur auf diesem Gerät
// (localStorage) – praktisch als privates Klassenbuch. Sitzplan, Personen und
// Gruppen wandern mit der Seite (.lt4docs / Server-Import), die Anwesenheit nicht.
import { useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { type AttendanceRecord, normalizeSeatingAttrs } from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import SeatingBlock from "../../../client/src/lt4/seating/seating-block";
import type { SeatingBackend } from "../../../client/src/lt4/seating/seating-types";

type Store = Record<string, Record<string, { status: AttendanceRecord["status"]; note?: string }>>;
const key = (id: string) => `lt4-app-attendance:${id}`;

function read(id: string): Store {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function write(id: string, store: Store) {
  try {
    localStorage.setItem(key(id), JSON.stringify(store));
  } catch {
    /* Speicher voll – egal */
  }
}

const dayRecords = (store: Store, date: string): AttendanceRecord[] =>
  Object.entries(store[date] ?? {}).map(([personId, e]) => ({ date, personId, ...e }));

export function localSeatingBackend(seatingId: string): SeatingBackend {
  return {
    available: true,
    loadDay: async (date) => ({ canRecord: true, records: dayRecords(read(seatingId), date), own: null }),
    mark: async (date, entries) => {
      const store = read(seatingId);
      const day = { ...(store[date] ?? {}) };
      for (const e of entries) {
        if (e.status) day[e.personId] = { status: e.status, ...(e.note ? { note: e.note } : {}) };
        else delete day[e.personId];
      }
      if (Object.keys(day).length) store[date] = day;
      else delete store[date];
      write(seatingId, store);
      return dayRecords(store, date);
    },
    loadAll: async () => {
      const store = read(seatingId);
      return Object.keys(store)
        .sort()
        .flatMap((d) => dayRecords(store, d));
    },
    reset: async () => {
      localStorage.removeItem(key(seatingId));
    },
  };
}

export default function SeatingView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = useMemo(() => normalizeSeatingAttrs(node.attrs), [node.attrs]);
  const backend = useMemo(() => localSeatingBackend(attrs.seatingId || "local"), [attrs.seatingId]);
  const [{ autoOpen, initialTab }] = useState(() => {
    const s = (editor.storage as any)?.seating;
    const open = !!s?.autoOpenId && s.autoOpenId === attrs.seatingId;
    if (open) {
      const tab = s.autoTab;
      s.autoOpenId = null;
      s.autoTab = null;
      return { autoOpen: true, initialTab: tab as string | null };
    }
    return { autoOpen: false, initialTab: null };
  });
  return (
    <NodeViewWrapper
      className={[clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected]
        .filter(Boolean)
        .join(" ")}
      contentEditable={false}
    >
      <SeatingBlock
        attrs={attrs}
        updateAttributes={(a) => updateAttributes(a as any)}
        canEdit={editor.isEditable}
        backend={backend}
        autoOpenSettings={autoOpen && attrs.people.length === 0}
        initialTab={initialTab}
      />
    </NodeViewWrapper>
  );
}
