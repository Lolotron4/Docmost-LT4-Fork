// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Zuordnungs- und Reihenfolge-Aufgaben (Knoten "matching") wie in der
// Web-Version. In der App bleiben die Antworten auf diesem Gerät; Karten und
// Einstellungen wandern mit der Seite (.lt4docs / Server-Import) und gelten
// dort wieder.
import { useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Box, Button, Group, Text, Tooltip } from "@mantine/core";
import {
  IconArrowsSort,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLayoutColumns,
  IconPencil,
  IconPuzzle,
  IconTrash,
} from "@tabler/icons-react";
import {
  type MatchingAnswer,
  type MatchingAttributes,
  decodeMatchingAnswer,
  matchingSolutionAnswer,
  encodeMatchingAnswer,
  matchingTask,
  scoreMatching,
} from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import MatchingBoard from "../../../client/src/lt4/matching/matching-board";
import MatchingEditModal from "../../../client/src/lt4/matching/matching-edit-modal";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const key = (id: string) => `lt4-app-matching:${id}`;

const KIND = {
  pairs: { label: "Paare zuordnen", icon: IconPuzzle },
  categories: { label: "In Gruppen sortieren", icon: IconLayoutColumns },
  order: { label: "Reihenfolge", icon: IconArrowsSort },
} as const;

function readRaw(id: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeRaw(id: string, v: string[] | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(v));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function MatchingView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as MatchingAttributes;
  const id = attrs.matchingId || "";
  const solutionOnly = attrs.saveMode === "all";
  const persist = attrs.saveMode !== "none" && !solutionOnly;
  const task = useMemo(() => matchingTask(attrs), [attrs.kind, attrs.targets, attrs.items]);
  const info = KIND[task.kind];
  const KindIcon = info.icon;

  const [raw, setRaw] = useState<string[]>(() => (persist ? readRaw(id) : []));
  const answer = useMemo(() => decodeMatchingAnswer(task, raw), [task, raw]);
  const score = useMemo(() => scoreMatching(task, answer), [task, answer]);
  const [checked, setChecked] = useState(false);
  const [solution, setSolution] = useState(false);
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.matching;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });

  const change = (next: MatchingAnswer) => {
    const encoded = encodeMatchingAnswer(task, next);
    setRaw(encoded);
    setChecked(false);
    if (persist) writeRaw(id, encoded);
  };
  const empty = task.kind === "order" ? task.items.length < 2 : !task.targets.length || !task.items.length;

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <KindIcon size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || info.label}</Text>
        </Group>
        {editor.isEditable && (
          <Tooltip label="Aufgabe bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-matching-interactive>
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

      {empty ? (
        <Text size="sm" c="dimmed" mt="sm">Noch keine Karten. Klicke auf den Stift, um Begriffe und Karten anzulegen.</Text>
      ) : (
        <MatchingBoard blockId={id} task={task} answer={solutionOnly ? matchingSolutionAnswer(task) : answer} onChange={change}
          checked={checked || solutionOnly} showSolution={solution} readOnly={solutionOnly} />
      )}

      {!empty && !solutionOnly && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-matching-interactive>
          <Group gap="xs">
            {attrs.allowCheck && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={() => setChecked(true)}>Prüfen</Button>
            )}
            {attrs.allowSolution && (
              <Button size="xs" variant="default" leftSection={solution ? <IconEyeOff size={14} /> : <IconEye size={14} />} onClick={() => setSolution(!solution)}>
                {solution ? "Lösung ausblenden" : "Lösung zeigen"}
              </Button>
            )}
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />}
              onClick={() => { setRaw([]); setChecked(false); setSolution(false); writeRaw(id, null); }}>
              Neu beginnen
            </Button>
          </Group>
          {checked && (
            <Badge variant="light" tt="none" color={score.correct === score.total ? "green" : score.correct === 0 ? "red" : "yellow"}>
              {score.correct} von {score.total} richtig
            </Badge>
          )}
        </Group>
      )}

      {editOpen && (
        <MatchingEditModal opened attrs={attrs} onClose={() => setEditOpen(false)}
          saveModeHint="Gilt auf dem Server. In der App bleiben Antworten immer nur auf diesem Gerät."
          onSave={(a) => { updateAttributes(a); setChecked(false); setEditOpen(false); }} />
      )}
    </NodeViewWrapper>
  );
}
