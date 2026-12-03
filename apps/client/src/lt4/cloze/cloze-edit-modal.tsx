// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Code,
  Group,
  Modal,
  MultiSelect,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type ClozeAttributes,
  type ClozeSaveMode,
  clozeGaps,
  clozeWordBank,
} from "@docmost/editor-ext";
import { getClozeGroups } from "./cloze-service";

type Props = {
  opened: boolean;
  attrs: ClozeAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<ClozeAttributes>) => void;
};

export default function ClozeEditModal({ opened, attrs, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [instruction, setInstruction] = useState(attrs.instruction || "");
  const [text, setText] = useState(attrs.text || "");
  const [extraWords, setExtraWords] = useState(attrs.extraWords || "");
  const [showWordBank, setShowWordBank] = useState(attrs.showWordBank ?? true);
  const [inputMode, setInputMode] = useState<"text" | "select">(attrs.inputMode || "text");
  const [caseSensitive, setCaseSensitive] = useState(!!attrs.caseSensitive);
  const [allowCheck, setAllowCheck] = useState(attrs.allowCheck ?? true);
  const [allowSolution, setAllowSolution] = useState(!!attrs.allowSolution);

  const [saveMode, setSaveMode] = useState<ClozeSaveMode>(attrs.saveMode || "person");
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: getClozeGroups,
    enabled: opened && saveMode === "group",
  });

  const gaps = useMemo(() => clozeGaps(text), [text]);
  const words = useMemo(
    () => clozeWordBank(text, extraWords, attrs.clozeId || ""),
    [text, extraWords, attrs.clozeId],
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Edit cloze text")}
      size="xl"
      // Tastatur im Dialog nicht an den Editor weitergeben
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Question 1")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          maxLength={200}
        />
        <Textarea
          label={t("Instruction")}
          placeholder={t("Fill in the gaps.")}
          value={instruction}
          onChange={(e) => setInstruction(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={6}
        />
        <Textarea
          label={t("Text with gaps")}
          description={
            <>
              {t("Put each gap in square brackets:")} <Code>[Stromfluss]</Code>.{" "}
              {t("Several correct answers:")} <Code>[Loch|Defektelektron]</Code>.
            </>
          }
          placeholder="Wenn du einen Halbleiter an eine Spannungsquelle anschließt, beginnt ein [Stromfluss]."
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          autosize
          minRows={6}
          maxRows={18}
          data-autofocus
        />
        <Text size="sm" c={gaps.length ? "dimmed" : "orange"}>
          {gaps.length
            ? t("{{count}} gaps recognised", { count: gaps.length })
            : t("No gaps recognised yet.")}
        </Text>

        <TextInput
          label={t("Extra words (distractors)")}
          description={t("Comma separated. They appear in the word list but are not correct anywhere.")}
          value={extraWords}
          onChange={(e) => setExtraWords(e.currentTarget.value)}
        />

        {words.length > 0 && (showWordBank || inputMode === "select") && (
          <Alert variant="light" color="gray" icon={<IconInfoCircle size={16} />} p="xs">
            <Text size="sm">
              {t("Word list")}: {words.join(", ")}
            </Text>
          </Alert>
        )}

        <Select
          label={t("Save answers")}
          value={saveMode}
          onChange={(v) => v && setSaveMode(v as ClozeSaveMode)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "person", label: t("Per person (e.g. exercises, tests)") },
            {
              group: t("For everyone"),
              items: [
                { value: "allEdit", label: t("For everyone: editing (everyone fills in together)") },
                { value: "all", label: t("For everyone: solutions (only editors fill in)") },
              ],
            },
            { value: "group", label: t("Per group (e.g. group work)") },
            { value: "none", label: t("Do not save (e.g. repeated practice)") },
          ]}
          description={
            saveMode === "all"
              ? t("Everyone sees the same answers. Only people who can edit the page can fill them in.")
              : saveMode === "allEdit"
                ? t("Everyone sees and fills in the same answers together, also with read access.")
                : saveMode === "group"
                ? t("Members of a group share their answers. People in several groups choose one.")
                : saveMode === "none"
                  ? t("Nothing is stored, the gaps are empty again after reloading.")
                  : t("Everyone fills in their own answers. You see all results via the chart icon.")
          }
        />
        {saveMode === "group" && (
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

        <Stack gap={6} mt="xs">
          <Text size="sm" fw={500}>
            {t("Answer input")}
          </Text>
          <SegmentedControl
            value={inputMode}
            onChange={(v) => setInputMode(v as "text" | "select")}
            data={[
              { value: "text", label: t("Type in") },
              { value: "select", label: t("Choose from list") },
            ]}
            w="fit-content"
          />
        </Stack>

        <Switch
          label={t("Show word list")}
          checked={showWordBank}
          onChange={(e) => setShowWordBank(e.currentTarget.checked)}
        />
        <Switch
          label={t("Case sensitive")}
          checked={caseSensitive}
          onChange={(e) => setCaseSensitive(e.currentTarget.checked)}
        />
        <Switch
          label={t("Readers may check their answers")}
          checked={allowCheck}
          onChange={(e) => setAllowCheck(e.currentTarget.checked)}
        />
        <Switch
          label={t("Readers may show the solution")}
          checked={allowSolution}
          onChange={(e) => setAllowSolution(e.currentTarget.checked)}
        />

        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            onClick={() =>
              onSave({
                title: title.trim(),
                instruction,
                text,
                extraWords,
                showWordBank,
                inputMode,
                caseSensitive,
                allowCheck,
                allowSolution,
                saveMode,
                groupIds: saveMode === "group" ? groupIds : [],
              })
            }
          >
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
