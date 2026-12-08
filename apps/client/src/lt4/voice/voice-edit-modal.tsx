// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Sprachaufnahme-Aufgaben. Wird auch von der LT4-Docs-App
 * genutzt, darum nur relative Importe; Gruppen kommen über loadGroups (nur Web).
 */
import { useState } from "react";
import {
  Button,
  Divider,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconVolume } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type VoiceAnswerAttributes,
  type VoiceSaveMode,
  type VoiceSolutionMode,
  normalizeVoiceLang,
  normalizeVoicePoints,
  VOICE_LANGUAGES,
  VOICE_MAX_ATTEMPTS,
  VOICE_MAX_POINTS,
  VOICE_MAX_SECONDS,
  VOICE_MIN_SECONDS,
  voiceMaxAttempts,
  voiceMaxSeconds,
} from "@docmost/editor-ext";
import { speakText, ttsSupported } from "../read-aloud/speech";

type GroupRef = { id: string; name: string };

type Props = {
  opened: boolean;
  attrs: VoiceAnswerAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<VoiceAnswerAttributes>) => void;
  loadGroups?: () => Promise<GroupRef[]>;
  saveModeHint?: string;
};

export default function VoiceEditModal({ opened, attrs, onClose, onSave, loadGroups, saveModeHint }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [question, setQuestion] = useState(attrs.question || "");
  const [promptText, setPromptText] = useState(attrs.promptText || "");
  const [promptLang, setPromptLang] = useState(normalizeVoiceLang(attrs.promptLang));
  const [allowListen, setAllowListen] = useState(attrs.allowListen !== false);
  const [maxSeconds, setMaxSeconds] = useState<number>(voiceMaxSeconds(attrs));
  const [maxAttempts, setMaxAttempts] = useState<number>(voiceMaxAttempts(attrs));
  const [maxPoints, setMaxPoints] = useState<number>(Number(attrs.maxPoints) || 0);
  const [sampleSolution, setSampleSolution] = useState(attrs.sampleSolution || "");
  const [solutionMode, setSolutionMode] = useState<VoiceSolutionMode>(attrs.solutionMode || "afterGrading");
  const [saveMode, setSaveMode] = useState<VoiceSaveMode>(attrs.saveMode === "group" ? "group" : "person");
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && saveMode === "group" && !!loadGroups,
  });

  const save = () =>
    onSave({
      title: title.trim(),
      question,
      promptText,
      promptLang: normalizeVoiceLang(promptLang),
      allowListen,
      maxSeconds: voiceMaxSeconds({ maxSeconds }),
      maxAttempts: voiceMaxAttempts({ maxAttempts }),
      maxPoints: normalizeVoicePoints(maxPoints, VOICE_MAX_POINTS) ?? 0,
      sampleSolution,
      solutionMode,
      saveMode,
      groupIds: saveMode === "group" ? groupIds : [],
    });

  return (
    <Modal opened={opened} onClose={onClose} size="lg" title={t("Edit voice recording task")}>
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          placeholder={t("Voice recording")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          data-autofocus
        />
        <Textarea
          label={t("Task")}
          placeholder={t("e.g. Read the text aloud. / Describe your weekend in English (1 minute).")}
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={8}
        />
        <Textarea
          label={t("Text to read or repeat (optional)")}
          description={t("Shown prominently. Learners can have it read aloud by the browser.")}
          value={promptText}
          onChange={(e) => setPromptText(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={10}
        />
        <Group grow align="flex-end">
          <Select
            label={t("Language of the text")}
            data={VOICE_LANGUAGES.map((l) => ({ value: l.value || "auto", label: t(l.label) }))}
            value={promptLang || "auto"}
            onChange={(v) => setPromptLang(!v || v === "auto" ? "" : v)}
            searchable
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
          />
          <Button
            variant="default"
            leftSection={<IconVolume size={16} />}
            disabled={!promptText.trim() || !ttsSupported()}
            onClick={() => speakText(promptText, { lang: promptLang || undefined, source: "voice-edit" })}
          >
            {t("Listen")}
          </Button>
        </Group>
        <Switch
          label={t("Learners may have the text read aloud")}
          description={t("Turn off if pronunciation is being tested.")}
          checked={allowListen}
          onChange={(e) => setAllowListen(e.currentTarget.checked)}
        />

        <Divider label={t("Recording")} labelPosition="left" />
        <Group grow>
          <NumberInput
            label={t("Maximum length (seconds)")}
            min={VOICE_MIN_SECONDS}
            max={VOICE_MAX_SECONDS}
            step={15}
            value={maxSeconds}
            onChange={(v) => setMaxSeconds(Number(v) || VOICE_MIN_SECONDS)}
          />
          <NumberInput
            label={t("Attempts (0 = unlimited)")}
            min={0}
            max={VOICE_MAX_ATTEMPTS}
            value={maxAttempts}
            onChange={(v) => setMaxAttempts(Number(v) || 0)}
          />
          <NumberInput
            label={t("Points (0 = only feedback)")}
            min={0}
            max={VOICE_MAX_POINTS}
            step={0.5}
            decimalScale={1}
            decimalSeparator=","
            value={maxPoints}
            onChange={(v) => setMaxPoints(Number(v) || 0)}
          />
        </Group>
        <Select
          label={t("Save recordings")}
          data={[
            { value: "person", label: t("Per person") },
            { value: "group", label: t("Per group (one recording per group)") },
          ]}
          value={saveMode}
          onChange={(v) => setSaveMode(v === "group" ? "group" : "person")}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
        {saveModeHint && (
          <Text size="xs" c="dimmed">
            {saveModeHint}
          </Text>
        )}
        {saveMode === "group" && loadGroups && (
          <MultiSelect
            label={t("Groups")}
            description={t("Empty = all groups")}
            data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
            value={groupIds}
            onChange={setGroupIds}
            searchable
            clearable
            comboboxProps={{ withinPortal: true }}
          />
        )}

        <Divider label={t("Notes for grading")} labelPosition="left" />
        <Textarea
          label={t("Expected answer / criteria")}
          placeholder={t("e.g. pronunciation, fluency, vocabulary ...")}
          value={sampleSolution}
          onChange={(e) => setSampleSolution(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={8}
        />
        <Select
          label={t("Learners see it")}
          data={[
            { value: "never", label: t("Never") },
            { value: "afterGrading", label: t("After grading") },
            { value: "always", label: t("Always") },
          ]}
          value={solutionMode}
          onChange={(v) => setSolutionMode((v as VoiceSolutionMode) || "afterGrading")}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />

        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
