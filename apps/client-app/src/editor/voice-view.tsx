// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Sprachaufnahme-Aufgabe (Knoten "voiceAnswer") in der App. Zum Üben: aufnehmen
// und anhören bleibt auf diesem Gerät (nur solange die Seite offen ist).
// Abgeben, Feedback und Punkte gibt es nur auf dem Server.
import { useEffect, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconMicrophone, IconPencil } from "@tabler/icons-react";
import { type VoiceAnswerAttributes, formatFreetextPoints, voiceMaxPoints, voiceMaxSeconds } from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import VoiceEditModal from "../../../client/src/lt4/voice/voice-edit-modal";
import VoicePlayer from "../../../client/src/lt4/voice/voice-player";
import VoicePrompt from "../../../client/src/lt4/voice/voice-prompt";
import VoiceRecorderPanel from "../../../client/src/lt4/voice/voice-recorder-panel";
import type { Recording } from "../../../client/src/lt4/voice/use-voice-recorder";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

export default function VoiceView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as VoiceAnswerAttributes;
  const id = attrs.voiceId || "";
  const max = voiceMaxPoints(attrs);
  const [rec, setRec] = useState<Recording | null>(null);
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.voiceAnswer;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });
  useEffect(() => () => {
    if (rec) URL.revokeObjectURL(rec.url);
  }, [rec]);

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconMicrophone size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || "Sprachaufnahme"}</Text>
          {max > 0 && <Text size="sm" c="dimmed">{formatFreetextPoints(max)} Punkte</Text>}
        </Group>
        {editor.isEditable && (
          <Tooltip label="Sprachaufnahme bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-voice-interactive>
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
        !attrs.promptText && <Text size="sm" c="dimmed">Noch keine Aufgabe. Klicke auf den Stift, um sie zu schreiben.</Text>
      )}
      {attrs.promptText && (
        <VoicePrompt text={attrs.promptText} lang={attrs.promptLang} voiceId={id} canListen={attrs.allowListen !== false || editor.isEditable} />
      )}

      <Box mt="sm">
        {rec && <VoicePlayer src={rec.url} durationMs={rec.durationMs} />}
        <Box mt={rec ? "sm" : 0}>
          <VoiceRecorderPanel
            maxSeconds={voiceMaxSeconds(attrs)}
            onRecorded={(r) => setRec((old) => {
              if (old) URL.revokeObjectURL(old.url);
              return r;
            })}
            label={rec ? "Neu aufnehmen" : "Zum Üben aufnehmen"}
          />
        </Box>
        <Text size="xs" c="dimmed" mt={6}>
          Übungsaufnahme nur auf diesem Gerät. Abgeben und Bewertung gibt es auf dem LT4-Docs-Server.
        </Text>
      </Box>

      {editOpen && (
        <VoiceEditModal
          opened={editOpen}
          attrs={attrs}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
          saveModeHint="Aufnahmen werden nur auf dem Server gespeichert und bewertet."
        />
      )}
    </NodeViewWrapper>
  );
}
