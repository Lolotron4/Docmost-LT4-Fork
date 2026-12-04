// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Auswahlfragen. Wird auch von der LT4-Docs-App genutzt,
 * darum nur relative Importe; Gruppen kommen über loadGroups (nur Web).
 */
import { useState } from "react";
import {
  ActionIcon,
  Button,
  Checkbox,
  Group,
  Modal,
  MultiSelect,
  Radio,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowDown,
  IconArrowUp,
  IconCopy,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type QuizAttributes,
  type QuizQuestion,
  type QuizSaveMode,
  createQuizShortId,
  newQuizQuestion,
  normalizeQuizQuestions,
  quizLetter,
  QUIZ_MAX_OPTIONS,
  QUIZ_MAX_QUESTIONS,
} from "@docmost/editor-ext";
import classes from "./quiz.module.css";

type GroupRef = { id: string; name: string };

type Props = {
  opened: boolean;
  attrs: QuizAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<QuizAttributes>) => void;
  /** Nur in der Web-Version: Gruppen für "Pro Gruppe" */
  loadGroups?: () => Promise<GroupRef[]>;
  /** Hinweis unter "Antworten speichern" (z. B. in der App) */
  saveModeHint?: string;
};

export default function QuizEditModal({ opened, attrs, onClose, onSave, loadGroups, saveModeHint }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [instruction, setInstruction] = useState(attrs.instruction || "");
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => {
    const qs = normalizeQuizQuestions(attrs.questions);
    return qs.length ? qs : [newQuizQuestion(false)];
  });
  const [shuffle, setShuffle] = useState(!!attrs.shuffle);
  const [allowCheck, setAllowCheck] = useState(attrs.allowCheck ?? true);
  const [allowSolution, setAllowSolution] = useState(!!attrs.allowSolution);
  const [saveMode, setSaveMode] = useState<QuizSaveMode>(attrs.saveMode || "person");
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && saveMode === "group" && !!loadGroups,
  });

  const updateQ = (qi: number, patch: Partial<QuizQuestion>) =>
    setQuestions((list) => list.map((q, i) => (i === qi ? { ...q, ...patch } : q)));

  const setType = (qi: number, multiple: boolean) =>
    setQuestions((list) =>
      list.map((q, i) => {
        if (i !== qi) return q;
        if (multiple) return { ...q, multiple };
        // Single Choice: nur die erste richtige Antwort behalten
        let seen = false;
        return {
          ...q,
          multiple,
          options: q.options.map((o) => {
            if (!o.correct) return o;
            if (seen) return { ...o, correct: false };
            seen = true;
            return o;
          }),
        };
      }),
    );

  const setCorrect = (qi: number, optionId: string, value: boolean) =>
    setQuestions((list) =>
      list.map((q, i) =>
        i !== qi
          ? q
          : {
              ...q,
              options: q.options.map((o) =>
                q.multiple
                  ? o.id === optionId
                    ? { ...o, correct: value }
                    : o
                  : { ...o, correct: o.id === optionId },
              ),
            },
      ),
    );

  const move = (qi: number, dir: -1 | 1) =>
    setQuestions((list) => {
      const next = [...list];
      const j = qi + dir;
      if (j < 0 || j >= next.length) return list;
      [next[qi], next[j]] = [next[j], next[qi]];
      return next;
    });

  const problems = questions
    .map((q, i) => {
      const filled = q.options.filter((o) => o.text.trim());
      if (!q.text.trim() && !filled.length) return null;
      if (filled.length < 2) return t("Question {{n}} needs at least two answers.", { n: i + 1 });
      if (!filled.some((o) => o.correct)) return t("Question {{n}} has no correct answer yet.", { n: i + 1 });
      return null;
    })
    .filter(Boolean) as string[];

  const save = () => {
    // leere Antwortzeilen und komplett leere Fragen weglassen
    const cleaned = questions
      .map((q) => ({
        ...q,
        text: q.text.trim(),
        explanation: (q.explanation ?? "").trim(),
        options: q.options
          .filter((o) => o.text.trim())
          .map((o) => ({ ...o, text: o.text.trim() })),
      }))
      .filter((q) => q.text || q.options.length);
    onSave({
      title: title.trim(),
      instruction,
      questions: cleaned,
      shuffle,
      allowCheck,
      allowSolution,
      saveMode,
      groupIds: saveMode === "group" ? groupIds : [],
    });
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Edit choice questions")}
      size="xl"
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
          placeholder={t("Tick the correct answer.")}
          value={instruction}
          onChange={(e) => setInstruction(e.currentTarget.value)}
          autosize
          minRows={1}
          maxRows={5}
        />

        <Text size="sm" fw={500} mt="xs">
          {t("Questions")}
        </Text>
        {questions.map((q, qi) => (
          <div key={q.id} className={classes.editQuestion}>
            <Group justify="space-between" mb={8} wrap="nowrap">
              <Group gap="xs" wrap="nowrap">
                <Text fw={700} c="blue">
                  {qi + 1}.
                </Text>
                <SegmentedControl
                  size="xs"
                  value={q.multiple ? "multiple" : "single"}
                  onChange={(v) => setType(qi, v === "multiple")}
                  data={[
                    { value: "single", label: t("Single choice") },
                    { value: "multiple", label: t("Multiple choice") },
                  ]}
                />
              </Group>
              <Group gap={2} wrap="nowrap">
                <Tooltip label={t("Move up")} withArrow>
                  <ActionIcon variant="subtle" color="gray" disabled={qi === 0} onClick={() => move(qi, -1)}>
                    <IconArrowUp size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Move down")} withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    disabled={qi === questions.length - 1}
                    onClick={() => move(qi, 1)}
                  >
                    <IconArrowDown size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Duplicate question")} withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    disabled={questions.length >= QUIZ_MAX_QUESTIONS}
                    onClick={() =>
                      setQuestions((list) => {
                        const copy: QuizQuestion = {
                          ...q,
                          id: createQuizShortId(),
                          options: q.options.map((o) => ({ ...o, id: createQuizShortId() })),
                        };
                        return [...list.slice(0, qi + 1), copy, ...list.slice(qi + 1)];
                      })
                    }
                  >
                    <IconCopy size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Delete question")} withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    disabled={questions.length <= 1}
                    onClick={() => setQuestions((list) => list.filter((_, i) => i !== qi))}
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </Group>
            <Textarea
              placeholder={t("Question")}
              aria-label={t("Question")}
              value={q.text}
              onChange={(e) => updateQ(qi, { text: e.currentTarget.value })}
              autosize
              minRows={1}
              maxRows={4}
              data-autofocus={qi === 0 ? true : undefined}
            />
            <Text size="xs" c="dimmed" mt={8} mb={4}>
              {q.multiple
                ? t("Answers – tick all correct ones")
                : t("Answers – choose the correct one")}
            </Text>
            <Stack gap={6}>
              {q.options.map((o, oi) => (
                <div key={o.id} className={classes.editOption}>
                  <Tooltip label={t("Correct answer")} withArrow>
                    {q.multiple ? (
                      <Checkbox
                        color="green"
                        checked={o.correct}
                        aria-label={t("Correct answer")}
                        onChange={(e) => setCorrect(qi, o.id, e.currentTarget.checked)}
                      />
                    ) : (
                      <Radio
                        color="green"
                        checked={o.correct}
                        aria-label={t("Correct answer")}
                        onChange={() => setCorrect(qi, o.id, true)}
                      />
                    )}
                  </Tooltip>
                  <Text size="sm" fw={700} c="dimmed" w={18}>
                    {quizLetter(oi)}
                  </Text>
                  <TextInput
                    style={{ flex: 1 }}
                    placeholder={t("Answer {{letter}}", { letter: quizLetter(oi) })}
                    value={o.text}
                    onChange={(e) => {
                      const text = e.currentTarget.value;
                      updateQ(qi, {
                        options: q.options.map((x) => (x.id === o.id ? { ...x, text } : x)),
                      });
                    }}
                    onKeyDown={(e) => {
                      // Enter in der letzten Zeile: neue Antwort anfügen
                      if (e.key === "Enter" && oi === q.options.length - 1 && q.options.length < QUIZ_MAX_OPTIONS) {
                        e.preventDefault();
                        updateQ(qi, {
                          options: [...q.options, { id: createQuizShortId(), text: "", correct: false }],
                        });
                      }
                    }}
                  />
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    aria-label={t("Remove answer")}
                    disabled={q.options.length <= 1}
                    onClick={() => updateQ(qi, { options: q.options.filter((x) => x.id !== o.id) })}
                  >
                    <IconTrash size={14} />
                  </ActionIcon>
                </div>
              ))}
            </Stack>
            <Group justify="space-between" mt={6}>
              <Button
                size="compact-xs"
                variant="subtle"
                leftSection={<IconPlus size={14} />}
                disabled={q.options.length >= QUIZ_MAX_OPTIONS}
                onClick={() =>
                  updateQ(qi, {
                    options: [...q.options, { id: createQuizShortId(), text: "", correct: false }],
                  })
                }
              >
                {t("Add answer")}
              </Button>
            </Group>
            <Textarea
              mt={8}
              size="xs"
              placeholder={t("Explanation (optional, shown with the solution)")}
              aria-label={t("Explanation")}
              value={q.explanation ?? ""}
              onChange={(e) => updateQ(qi, { explanation: e.currentTarget.value })}
              autosize
              minRows={1}
              maxRows={4}
            />
          </div>
        ))}
        <Group gap="xs">
          <Button
            variant="light"
            size="xs"
            leftSection={<IconPlus size={14} />}
            disabled={questions.length >= QUIZ_MAX_QUESTIONS}
            onClick={() => setQuestions((list) => [...list, newQuizQuestion(false)])}
          >
            {t("Add single choice question")}
          </Button>
          <Button
            variant="light"
            size="xs"
            color="grape"
            leftSection={<IconPlus size={14} />}
            disabled={questions.length >= QUIZ_MAX_QUESTIONS}
            onClick={() => setQuestions((list) => [...list, newQuizQuestion(true)])}
          >
            {t("Add multiple choice question")}
          </Button>
        </Group>
        {problems.length > 0 && (
          <Stack gap={2}>
            {problems.map((p) => (
              <Text key={p} size="sm" c="orange">
                {p}
              </Text>
            ))}
          </Stack>
        )}

        <Select
          mt="xs"
          label={t("Save answers")}
          value={saveMode}
          onChange={(v) => v && setSaveMode(v as QuizSaveMode)}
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
            saveModeHint ??
            (saveMode === "all"
              ? t("Everyone sees the same answers. Only people who can edit the page can fill them in.")
              : saveMode === "allEdit"
                ? t("Everyone sees and fills in the same answers together, also with read access.")
                : saveMode === "group"
                  ? t("Members of a group share their answers. People in several groups choose one.")
                  : saveMode === "none"
                    ? t("Nothing is stored, the answers are empty again after reloading.")
                    : t("Everyone fills in their own answers. You see all results via the chart icon."))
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

        <Switch
          label={t("Shuffle answers")}
          description={t("Same order for everyone, but not as typed in.")}
          checked={shuffle}
          onChange={(e) => setShuffle(e.currentTarget.checked)}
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
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
