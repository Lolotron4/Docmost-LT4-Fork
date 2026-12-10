// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Gemeinsame Schnittstelle der Chemie-/Physik-Blöcke zum Speichern von
 * Antworten (Web: Server über /cloze/*, App: Gerät). Nur relative Importe,
 * weil die LT4-Docs-App diese Dateien mitbenutzt.
 */
import { type ReactNode, useEffect, useState } from "react";
import type { NodeViewProps } from "@tiptap/react";

export type SciTaskApi = {
  values: Record<string, string>;
  setValue: (key: string, value: string) => void;
  /** Mehrere Werte auf einmal ändern (leerer Text löscht) */
  setValues?: (patch: Record<string, string>) => void;
  /** Speicherschlüssel (u:…/g:…/all) – Startwert für Zufallsaufgaben */
  scopeKey?: string;
  checked: boolean;
  check: () => void;
  clear: () => void;
  readOnly: boolean;
  /** Speicherart "Nicht speichern – nur Lösungen" */
  solutionOnly: boolean;
  headerExtras?: ReactNode;
  status?: ReactNode;
  notice?: ReactNode;
};

/** Gruppen laden (für die Speicherart "pro Gruppe" im Einstellungsdialog). */
export type LoadGroups = () => Promise<{ id: string; name: string }[]>;

export type SciBlockProps = NodeViewProps & {
  /** Schreibrecht (auch im Lesemodus): darf Lösungen sehen */
  canControl: boolean;
  task: SciTaskApi;
  loadGroups?: LoadGroups;
};

export const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

/**
 * Bearbeiten/Lesen: setEditable(…, false) löst keine Transaktion aus, darum
 * das contenteditable-Attribut des Editors beobachten.
 */
export function useEditable(editor: NodeViewProps["editor"]) {
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    let dom: HTMLElement | null = null;
    try {
      dom = editor.view.dom as HTMLElement;
    } catch {
      return;
    }
    const sync = () => setEditable(editor.isEditable);
    const mo = new MutationObserver(sync);
    mo.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    editor.on("transaction", sync);
    sync();
    return () => {
      mo.disconnect();
      editor.off("transaction", sync);
    };
  }, [editor]);
  return editable;
}

/** Offene Einstellungsdialoge (bleiben bei Neuaufbau des NodeViews offen). */
const openDialogs = new Set<string>();

export function useEditDialog(editor: NodeViewProps["editor"], storageKey: string, blockId: string, editing: boolean) {
  const [open, setOpenState] = useState(() => !!blockId && openDialogs.has(blockId));
  const setOpen = (v: boolean) => {
    if (v) openDialogs.add(blockId);
    else openDialogs.delete(blockId);
    setOpenState(v);
  };
  useEffect(() => {
    const storage = (editor.storage as any)?.[storageKey];
    if (storage?.autoOpenId && storage.autoOpenId === blockId && editing) {
      storage.autoOpenId = null;
      setOpen(true);
    }
  }, [blockId]);
  return [open, setOpen] as const;
}

/** Leere Schnittstelle (Blöcke ohne Aufgabe). */
export const NO_TASK: SciTaskApi = {
  values: {},
  setValue: () => {},
  checked: false,
  check: () => {},
  clear: () => {},
  readOnly: false,
  solutionOnly: false,
};
