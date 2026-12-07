// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Freitext-Aufgabe (Knoten "freetext") in der App. Die Antwort bleibt auf
// diesem Gerät; Abgeben, Feedback und Punkte gibt es nur auf dem Server. Frage
// und Einstellungen wandern mit der Seite (.lt4docs / Server-Import).
import { useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Box, Button, Collapse, Group, Text, Textarea, Tooltip } from "@mantine/core";
import { IconBulb, IconPencil, IconWriting } from "@tabler/icons-react";
import {
  type FreetextAttributes,
  formatFreetextPoints,
  freetextMaxPoints,
  freetextWordCount,
} from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import classes from "../../../client/src/lt4/freetext/freetext.module.css";
import FreetextEditModal from "../../../client/src/lt4/freetext/freetext-edit-modal";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const key = (id: string) => `lt4-app-freetext:${id}`;

function readAnswer(id: string): string {
  try {
    return localStorage.getItem(key(id)) ?? "";
  } catch {
    return "";
  }
}
function writeAnswer(id: string, v: string) {
  try {
    if (v) localStorage.setItem(key(id), v);
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function FreetextView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as FreetextAttributes;
  const id = attrs.freetextId || "";
  const max = freetextMaxPoints(attrs);
  const [text, setText] = useState(() => readAnswer(id));
  const [solution, setSolution] = useState(false);
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.freetext;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });
  const words = freetextWordCount(text);
  const showSolution = !!attrs.sampleSolution && (editor.isEditable || attrs.solutionMode === "always");

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconWriting size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || "Freitext-Antwort"}</Text>
          {max > 0 && <Text size="sm" c="dimmed">{formatFreetextPoints(max)} Punkte</Text>}
        </Group>
        {editor.isEditable && (
          <Tooltip label="Freitext-Aufgabe bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-freetext-interactive>
              <IconPencil size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>

      {attrs.question ? (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>{attrs.question}</Text>
        </Box>
      ) : (
        <Text size="sm" c="dimmed">Noch keine Aufgabe. Klicke auf den Stift, um die Frage zu schreiben.</Text>
      )}

      <Box mt="sm" data-freetext-interactive>
        <Textarea className={classes.answer} placeholder="Schreibe hier deine Antwort ..." value={text}
          onChange={(e) => { setText(e.currentTarget.value); writeAnswer(id, e.currentTarget.value); }}
          autosize minRows={4} maxRows={20} />
      </Box>

      {showSolution && (
        <Box mt="sm" data-freetext-interactive>
          <Button size="xs" variant="subtle" leftSection={<IconBulb size={14} />} onClick={() => setSolution(!solution)}>
            {solution ? "Musterlösung ausblenden" : "Musterlösung zeigen"}
          </Button>
          <Collapse expanded={solution}>
            <Box className={classes.solution}>
              <Text size="sm" className={clozeClasses.preWrap}>{attrs.sampleSolution}</Text>
            </Box>
          </Collapse>
        </Box>
      )}

      <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer}>
        <Text size="xs" c="dimmed">Abgeben und Feedback gibt es auf dem Server.</Text>
        <Text size="xs" c="dimmed">{words === 1 ? "1 Wort" : `${words} Wörter`} · nur auf diesem Gerät</Text>
      </Group>

      {editOpen && (
        <FreetextEditModal opened attrs={attrs} onClose={() => setEditOpen(false)}
          saveModeHint="Gilt auf dem Server. In der App bleibt die Antwort immer nur auf diesem Gerät."
          peerHint="Peer-Feedback gibt es nur auf dem Server; die Einstellung wird beim Hochladen übernommen."
          onSave={(a) => { updateAttributes(a); setEditOpen(false); }} />
      )}
    </NodeViewWrapper>
  );
}
