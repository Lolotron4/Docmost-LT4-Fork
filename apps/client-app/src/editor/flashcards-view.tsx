// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernkarten (Knoten "flashcards") wie in der Web-Version. In der App bleibt
// der Lernstand auf diesem Gerät (komplett offline); Karten und Einstellungen
// wandern mit der Seite (.lt4docs / Server-Import) und gelten dort wieder.
import { useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconCards, IconPencil } from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import {
  type FlashcardProgress,
  type FlashcardsAttributes,
  flashcardItems,
  normalizeFlashcardProgress,
  normalizeFlashcards,
} from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import FlashcardsPanel from "../../../client/src/lt4/flashcards/flashcards-panel";
import FlashcardsEditModal from "../../../client/src/lt4/flashcards/flashcards-edit-modal";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const key = (id: string) => `lt4-app-flashcards:${id}`;

function readProgress(id: string): FlashcardProgress {
  try {
    return normalizeFlashcardProgress(localStorage.getItem(key(id)) || "{}");
  } catch {
    return {};
  }
}
function writeProgress(id: string, v: FlashcardProgress | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(v));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function FlashcardsView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as FlashcardsAttributes;
  const id = attrs.deckId || "";
  const persist = attrs.saveMode !== "none";
  const count = flashcardItems(normalizeFlashcards(attrs.cards), attrs.direction || "front").length;

  const [progress, setProgress] = useState<FlashcardProgress>(() => (persist ? readProgress(id) : {}));
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.flashcards;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconCards size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || "Lernkarten"}</Text>
          {count > 0 && <Text size="sm" c="dimmed">{count === 1 ? "1 Karte" : `${count} Karten`}</Text>}
        </Group>
        {editor.isEditable && (
          <Tooltip label="Lernkarten bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-flashcards-interactive>
              <IconPencil size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>

      {attrs.instruction && (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>{attrs.instruction}</Text>
        </Box>
      )}

      <FlashcardsPanel
        deckId={id}
        attrs={attrs}
        progress={progress}
        persist={persist}
        canEdit={editor.isEditable}
        onRate={(k, entry) =>
          setProgress((p) => {
            const next = { ...p, [k]: entry };
            writeProgress(id, next);
            return next;
          })
        }
        onReset={() =>
          modals.openConfirmModal({
            title: "Lernstand zurücksetzen",
            children: <Text size="sm">Alle Karten wieder an den Anfang legen? Dein Lernstand für diese Karten wird gelöscht.</Text>,
            labels: { confirm: "Zurücksetzen", cancel: "Abbrechen" },
            confirmProps: { color: "red" },
            onConfirm: () => {
              setProgress({});
              writeProgress(id, null);
            },
          })
        }
        status={persist ? "Lernstand auf diesem Gerät gespeichert" : "Lernstand wird nicht gespeichert"}
      />

      {editOpen && (
        <FlashcardsEditModal opened attrs={attrs} onClose={() => setEditOpen(false)}
          saveModeHint="Gilt auf dem Server. In der App bleibt der Lernstand immer auf diesem Gerät."
          onSave={(a) => { updateAttributes(a); setEditOpen(false); }} />
      )}
    </NodeViewWrapper>
  );
}
