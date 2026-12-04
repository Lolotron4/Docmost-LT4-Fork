// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Freitext-Aufgaben. Wird auch von der LT4-Docs-App
 * genutzt, darum nur relative Importe; Gruppen kommen über loadGroups (nur Web).
 */
import { useState } from "react";
import {
  Button,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  TextInput,
  Textarea,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type FreetextAttributes,
  type FreetextSaveMode,
  type FreetextSolutionMode,
  FREETEXT_MAX_POINTS,
  normalizeFreetextPoints,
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
};

const toInt = (v: string | number, max: number) => {
  const n = Math.round(Number(v) || 0);
  return Math.min(Math.max(n, 0), max);
};

export default function FreetextEditModal({ opened, attrs, onClose, onSave, loadGroups, saveModeHint }: Props) {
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
