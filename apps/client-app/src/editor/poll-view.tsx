// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Umfragen (Knoten "poll") wie in der Web-Version. In der App gibt es keinen
// Server, darum zählt nur die eigene Stimme auf diesem Gerät. Frage, Optionen
// und Einstellungen wandern mit der Seite (.lt4docs / Server-Import); auf dem
// Server stimmen dann alle ab.
import { useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Box, Button, Group, Text, Tooltip } from "@mantine/core";
import { IconCalendarEvent, IconChartBar, IconPencil, IconSpy, IconTrash } from "@tabler/icons-react";
import {
  type PollChoices,
  countPollVotes,
  isPollClosed,
  normalizePollAttrs,
  pollVisibleOptions,
  validatePollVote,
} from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import PollBody from "../../../client/src/lt4/poll/poll-body";
import PollEditModal from "../../../client/src/lt4/poll/poll-edit-modal";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const key = (id: string) => `lt4-app-poll:${id}`;

function readVote(id: string): PollChoices | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}
function writeVote(id: string, v: PollChoices | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(v));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function PollView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = useMemo(() => normalizePollAttrs(node.attrs), [node.attrs]);
  const id = attrs.pollId || "";
  const [saved, setSaved] = useState<PollChoices | null>(() => readVote(id));
  const [draft, setDraft] = useState<PollChoices>(() => saved ?? {});
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.poll;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });
  const closed = isPollClosed(attrs);
  const options = pollVisibleOptions(attrs.kind, attrs.options);
  const check = validatePollVote(attrs, draft);
  const results = saved
    ? { ...countPollVotes(attrs.kind, attrs.options, [saved]), ballots: [] }
    : null;

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          {attrs.kind === "schedule" ? (
            <IconCalendarEvent size={18} className={clozeClasses.headerIcon} />
          ) : (
            <IconChartBar size={18} className={clozeClasses.headerIcon} />
          )}
          <Text fw={600}>{attrs.question || "Umfrage"}</Text>
        </Group>
        <Group gap={6} wrap="nowrap" data-poll-interactive>
          {attrs.anonymous && (
            <Badge variant="light" color="dark" tt="none" radius="sm" leftSection={<IconSpy size={12} />}>Anonym</Badge>
          )}
          {closed && <Badge variant="light" color="red" tt="none" radius="sm">Beendet</Badge>}
          {editor.isEditable && (
            <Tooltip label="Umfrage bearbeiten" withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {attrs.description && (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>{attrs.description}</Text>
        </Box>
      )}

      {options.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">Noch keine Optionen. Klicke auf den Stift, um Optionen anzulegen.</Text>
      ) : (
        <PollBody attrs={attrs} draft={draft} results={results} onChange={closed ? undefined : setDraft} />
      )}

      {options.length > 0 && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-poll-interactive>
          <Group gap="xs">
            {!closed && (
              <Button size="xs" disabled={!check.ok} onClick={() => {
                if (!check.ok) return;
                writeVote(id, check.choices);
                setSaved(check.choices);
              }}>
                {saved ? "Stimme ändern" : "Abstimmen"}
              </Button>
            )}
            {saved && (
              <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />}
                onClick={() => { writeVote(id, null); setSaved(null); setDraft({}); }}>
                Stimme löschen
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">In der App zählt nur deine Stimme auf diesem Gerät. Auf dem Server stimmen alle ab.</Text>
        </Group>
      )}

      {editOpen && (
        <PollEditModal opened attrs={attrs} onClose={() => setEditOpen(false)}
          hint="Gruppen, die abstimmen dürfen, legst du in der Web-Version fest."
          onSave={(a) => { updateAttributes(a); setEditOpen(false); }} />
      )}
    </NodeViewWrapper>
  );
}
