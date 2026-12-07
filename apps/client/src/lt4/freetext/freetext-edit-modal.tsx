// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Freitext-Aufgaben. Wird auch von der LT4-Docs-App
 * genutzt, darum nur relative Importe; Gruppen kommen über loadGroups (nur Web).
 */
import { useState } from "react";
import {
  ActionIcon,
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
import { IconPlus, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type FreetextAttributes,
  type FreetextSaveMode,
  type FreetextSolutionMode,
  FREETEXT_MAX_POINTS,
  normalizeFreetextPoints,
  createPeerCriterionId,
  defaultPeerCriteria,
  normalizePeerCount,
  normalizePeerCriteria,
  normalizePeerVisibility,
  PEER_MAX_COUNT,
  PEER_MAX_CRITERIA,
  PEER_MAX_CRITERION_LENGTH,
  type PeerCriterion,
  type PeerVisibility,
} from "@docmost/editor-ext";

type GroupRef = { id: string; name: string };

type Props = {
  opened: boolean;
  attrs: FreetextAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<FreetextAttributes>) => void;
  /** Nur in der Web-Version: Gruppen für "Pro Gruppe" */
  loadGroups?: () => Promise<GroupRef[]>;
  /** Hinweis unter "Antworten speichern" (z. B. in der App) */
  saveModeHint?: string;
  /** Hinweis beim Peer-Feedback (z. B. "nur auf dem Server" in der App) */
  peerHint?: string;
};

const toInt = (v: string | number, max: number) => {
  const n = Math.round(Number(v) || 0);
  return Math.min(Math.max(n, 0), max);
};

export default function FreetextEditModal({ opened, attrs, onClose, onSave, loadGroups, saveModeHint, peerHint }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [question, setQuestion] = useState(attrs.question || "");
  const [maxPoints, setMaxPoints] = useState<number>(Number(attrs.maxPoints) || 0);
  const [minWords, setMinWords] = useState<number>(Number(attrs.minWords) || 0);
  const [maxWords, setMaxWords] = useState<number>(Number(attrs.maxWords) || 0);
  const [sampleSolution, setSampleSolution] = useState(attrs.sampleSolution || "");
  const [solutionMode, setSolutionMode] = useState<FreetextSolutionMode>(attrs.solutionMode || "afterGrading");
  const [saveMode, setSaveMode] = useState<FreetextSaveMode>(attrs.saveMode === "group" ? "group" : "person");
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const [peerEnabled, setPeerEnabled] = useState<boolean>(!!attrs.peerEnabled);
  const [peerCount, setPeerCount] = useState<number>(normalizePeerCount(attrs.peerCount));
  const [peerCriteria, setPeerCriteria] = useState<PeerCriterion[]>(() => {
    const list = normalizePeerCriteria(attrs.peerCriteria);
    return list.length || attrs.peerEnabled ? list : [];
  });
  const [peerAnonymous, setPeerAnonymous] = useState<boolean>(attrs.peerAnonymous !== false);
  const [peerVisibility, setPeerVisibility] = useState<PeerVisibility>(normalizePeerVisibility(attrs.peerVisibility));
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && saveMode === "group" && !!loadGroups,
  });

  const wordProblem =
    minWords > 0 && maxWords > 0 && minWords > maxWords
      ? t("The minimum must not be larger than the maximum.")
      : null;

  const save = () => {
    if (wordProblem) return;
    onSave({
      title: title.trim(),
      question,
      maxPoints: normalizeFreetextPoints(maxPoints, FREETEXT_MAX_POINTS) ?? 0,
      minWords,
      maxWords,
      sampleSolution,
      solutionMode,
      saveMode,
      groupIds: saveMode === "group" ? groupIds : [],
      peerEnabled,
      peerCount: normalizePeerCount(peerCount),
      peerCriteria: normalizePeerCriteria(
        peerCriteria.map((c) => ({ ...c, label: c.label.trim() })),
      ),
      peerAnonymous,
      peerVisibility,
    });
  };

  return (
    <Modal opened={opened} onClose={onClose} size="lg" title={t("Edit free text task")}>
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          placeholder={t("Free text answer")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          data-autofocus
        />
        <Textarea
          label={t("Task")}
          description={t("The question or task that learners answer in their own words.")}
          placeholder={t("e.g. Explain in your own words why ...")}
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
          autosize
          minRows={3}
          maxRows={10}
        />
        <Group grow align="flex-start">
          <NumberInput
            label={t("Points")}
            description={t("0 = feedback only, no points")}
            min={0}
            max={FREETEXT_MAX_POINTS}
            step={0.5}
            decimalScale={1}
            decimalSeparator=","
            value={maxPoints}
            onChange={(v) => setMaxPoints(Math.max(0, Number(v) || 0))}
          />
          <NumberInput
            label={t("Minimum words")}
            description={t("0 = no limit")}
            min={0}
            max={10000}
            value={minWords}
            onChange={(v) => setMinWords(toInt(v, 10000))}
          />
          <NumberInput
            label={t("Maximum words")}
            description={t("0 = no limit")}
            min={0}
            max={10000}
            value={maxWords}
            onChange={(v) => setMaxWords(toInt(v, 10000))}
            error={wordProblem}
          />
        </Group>
        <Textarea
          label={t("Sample solution")}
          description={t("Expected answer or grading notes. People who can edit the page always see it while grading.")}
          value={sampleSolution}
          onChange={(e) => setSampleSolution(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={10}
        />
        <Select
          label={t("Show sample solution to learners")}
          value={solutionMode}
          onChange={(v) => v && setSolutionMode(v as FreetextSolutionMode)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "afterGrading", label: t("After their answer has been graded") },
            { value: "always", label: t("Always (e.g. for self-checking)") },
            { value: "never", label: t("Never") },
          ]}
        />
        <Select
          label={t("Save answers")}
          value={saveMode}
          onChange={(v) => v && setSaveMode(v as FreetextSaveMode)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "person", label: t("Per person (e.g. exercises, tests)") },
            { value: "group", label: t("Per group (e.g. group work)") },
          ]}
          description={
            saveModeHint ??
            (saveMode === "group"
              ? t("Each group writes and submits one answer together and gets one grade.")
              : t("Everyone writes and submits their own answer. You grade them via the grading icon."))
          }
        />
        {saveMode === "group" && loadGroups && (
          <MultiSelect
            label={t("Groups")}
            placeholder={groupIds.length ? undefined : t("All groups")}
            description={t("Leave empty to allow all groups.")}
            data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
            value={groupIds}
            onChange={setGroupIds}
            searchable
            clearable
            comboboxProps={{ withinPortal: true }}
          />
        )}
        <Divider label={t("Peer feedback")} labelPosition="left" mt="xs" />
        <Switch
          label={t("Learners review each other's answers")}
          description={
            peerHint ??
            t("After handing in, you distribute the answers. Everyone rates other answers by criteria and gives tips. You see all reviews.")
          }
          checked={peerEnabled}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            setPeerEnabled(on);
            if (on && peerCriteria.length === 0) setPeerCriteria(defaultPeerCriteria());
          }}
        />
        {peerEnabled && (
          <Stack gap="sm" pl="md">
            <Group grow align="flex-start">
              <NumberInput
                label={saveMode === "group" ? t("Answers per group") : t("Answers per person")}
                description={t("How many answers of others each one reviews")}
                min={1}
                max={PEER_MAX_COUNT}
                value={peerCount}
                onChange={(v) => setPeerCount(normalizePeerCount(v))}
              />
              <Select
                label={t("Authors see the feedback")}
                value={peerVisibility}
                onChange={(v) => v && setPeerVisibility(v as PeerVisibility)}
                allowDeselect={false}
                comboboxProps={{ withinPortal: true }}
                data={[
                  { value: "afterOwn", label: t("After finishing their own reviews") },
                  { value: "immediately", label: t("Immediately") },
                  { value: "released", label: t("After you release it") },
                ]}
              />
            </Group>
            <Switch
              label={t("Anonymous")}
              description={t("Learners do not see whose answer they review or who reviewed them. You always see the names.")}
              checked={peerAnonymous}
              onChange={(e) => setPeerAnonymous(e.currentTarget.checked)}
            />
            <div>
              <Text size="sm" fw={500}>
                {t("Criteria (1–5 stars each)")}
              </Text>
              <Text size="xs" c="dimmed" mb={6}>
                {t("Without criteria, learners only write what is good and a tip.")}
              </Text>
              <Stack gap={6}>
                {peerCriteria.map((c, i) => (
                  <Group key={c.id} gap={6} wrap="nowrap">
                    <TextInput
                      style={{ flex: 1 }}
                      size="xs"
                      value={c.label}
                      maxLength={PEER_MAX_CRITERION_LENGTH}
                      placeholder={t("e.g. Arguments are convincing")}
                      onChange={(e) => {
                        const label = e.currentTarget.value;
                        setPeerCriteria((list) => list.map((x, j) => (j === i ? { ...x, label } : x)));
                      }}
                    />
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={t("Remove")}
                      onClick={() => setPeerCriteria((list) => list.filter((_, j) => j !== i))}
                    >
                      <IconX size={14} />
                    </ActionIcon>
                  </Group>
                ))}
              </Stack>
              <Button
                mt={6}
                size="xs"
                variant="subtle"
                leftSection={<IconPlus size={14} />}
                disabled={peerCriteria.length >= PEER_MAX_CRITERIA}
                onClick={() => setPeerCriteria((list) => [...list, { id: createPeerCriterionId(), label: "" }])}
              >
                {t("Add criterion")}
              </Button>
            </div>
          </Stack>
        )}
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save} disabled={!!wordProblem}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
