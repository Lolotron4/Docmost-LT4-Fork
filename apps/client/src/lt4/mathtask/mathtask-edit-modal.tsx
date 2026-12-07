// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen der Rechenaufgaben: Aufgaben (Text mit Platzhaltern, Lösung,
 * Einheit, Rundung), Zufallszahlen (Bereich, Liste, Formel), Bedingungen,
 * Durchgänge und Speicherart. Wird auch von der LT4-Docs-App genutzt (nur
 * relative Importe; Gruppen nur im Web).
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Button,
  Fieldset,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconDice5, IconListNumbers, IconPlus, IconTrash } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type MathQuestion,
  type MathTaskAttributes,
  type MathTaskSaveMode,
  type MathVar,
  type MathVarKind,
  MATHTASK_MAX_QUESTIONS,
  MATHTASK_MAX_ROUNDS,
  VAR_NAME_RE,
  defaultMathQuestion,
  defaultMathVar,
  formatMathSolution,
  formulaError,
  mathConditions,
  mathTaskConfig,
  mathTaskHasRandom,
  mathTaskItems,
  parseFixedTasks,
  normalizeMathQuestions,
  normalizeMathSaveMode,
  normalizeMathVars,
  normalizeRounds,
} from "@docmost/editor-ext";
import { MathText } from "./mathtask-text";
import classes from "./mathtask.module.css";

type Props = {
  opened: boolean;
  attrs: MathTaskAttributes;
  onClose: () => void;
  onSave: (next: Partial<MathTaskAttributes>) => void;
  loadGroups?: () => Promise<{ id: string; name: string }[]>;
  draft?: Partial<MathTaskAttributes>;
  onDraft?: (draft: Partial<MathTaskAttributes>) => void;
};

const NEXT_NAMES = ["a", "b", "c", "d", "n", "m", "p", "q", "r", "s", "u", "v", "w", "x", "y", "z"];

export default function MathTaskEditModal({ opened, attrs: saved, onClose, onSave, loadGroups, draft, onDraft }: Props) {
  const { t } = useTranslation();
  const [attrs] = useState<MathTaskAttributes>(() => ({ ...saved, ...(draft || {}) }));
  const [title, setTitle] = useState(attrs.title || "");
  const [prompt, setPrompt] = useState(attrs.prompt || "");
  const [variables, setVariables] = useState<MathVar[]>(() => normalizeMathVars(attrs.variables));
  const [conditions, setConditions] = useState(attrs.conditions || "");
  const [questions, setQuestions] = useState<MathQuestion[]>(() => {
    const q = normalizeMathQuestions(attrs.questions);
    return q.length ? q : [defaultMathQuestion()];
  });
  const [rounds, setRounds] = useState(normalizeRounds(attrs.rounds));
  const [saveMode, setSaveMode] = useState<MathTaskSaveMode>(normalizeMathSaveMode(attrs.saveMode));
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const [allowCheck, setAllowCheck] = useState(attrs.allowCheck !== false);
  const [allowSolution, setAllowSolution] = useState(!!attrs.allowSolution);
  const [allowNewNumbers, setAllowNewNumbers] = useState(!!attrs.allowNewNumbers);
  const [previewSeed, setPreviewSeed] = useState(0);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);

  const addBulk = () => {
    const { questions: parsed, errors } = parseFixedTasks(bulkText);
    setBulkErrors(errors);
    if (!parsed.length) return;
    setQuestions((l) => {
      // Leere Startaufgabe ersetzen
      const kept = l.filter((q) => q.text.trim() || q.answer.trim());
      return [...kept, ...parsed].slice(0, MATHTASK_MAX_QUESTIONS);
    });
    setBulkText(errors.join("\n"));
    if (!errors.length) setBulkOpen(false);
  };

  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && saveMode === "group" && !!loadGroups,
  });

  const next = (): Partial<MathTaskAttributes> => ({
    title: title.trim(),
    prompt,
    variables,
    conditions,
    questions,
    rounds,
    saveMode,
    groupIds,
    allowCheck,
    allowSolution,
    allowNewNumbers,
  });

  useEffect(() => {
    onDraft?.(next());
  }, [title, prompt, variables, conditions, questions, rounds, saveMode, groupIds, allowCheck, allowSolution, allowNewNumbers]);

  // Fehler: Namen, Formeln, Platzhalter
  const names = variables.map((v) => v.name.trim());
  const varErrors = variables.map((v, i) => {
    const name = v.name.trim();
    if (!VAR_NAME_RE.test(name)) return t("One letter, e.g. a or a_1");
    if (name === "e") return t("e is Euler's number");
    if (names.indexOf(name) !== i) return t("Name used twice");
    if (v.kind === "formula") return formulaError(v.formula, names.slice(0, i)) ? t("Formula: {{msg}}", { msg: formulaError(v.formula, names.slice(0, i)) }) : null;
    if (v.kind === "list" && !v.list.trim()) return t("Enter values");
    if (v.kind === "fixed" && !Number.isFinite(Number(String(v.formula).replace(",", ".")))) return t("Enter a number");
    if (v.kind === "range" && v.max < v.min) return t("From must be smaller than to");
    return null;
  });
  const questionErrors = questions.map((q) => {
    if (!q.answer.trim()) return t("Enter a solution formula");
    const err = formulaError(q.answer, names);
    if (err) return t("Solution: {{msg}}", { msg: err });
    const bad = [...q.text.matchAll(/\{([^{}]+)\}/g)].map((m) => formulaError(m[1], names)).find(Boolean);
    if (bad) return t("Placeholder: {{msg}}", { msg: bad });
    return null;
  });
  const condErrors = mathConditions(conditions)
    .map((c) => {
      const parts = c.split(/<=|>=|!=|≠|≤|≥|==|<|>|=/);
      const err = parts.map((p) => formulaError(p, names)).find(Boolean);
      return err ? `${c}: ${err}` : null;
    })
    .filter(Boolean) as string[];

  const previewCfg = useMemo(
    () => mathTaskConfig({ mathTaskId: attrs.mathTaskId, variables, conditions, questions, rounds: 1 }),
    [variables, conditions, questions, attrs.mathTaskId],
  );
  const preview = useMemo(() => mathTaskItems(previewCfg, `preview:${previewSeed}`), [previewCfg, previewSeed]);

  const setVar = (id: string, patch: Partial<MathVar>) => setVariables((l) => l.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const setQ = (id: string, patch: Partial<MathQuestion>) => setQuestions((l) => l.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  const moveQ = (idx: number, dir: -1 | 1) =>
    setQuestions((l) => {
      const n = [...l];
      const j = idx + dir;
      if (j < 0 || j >= n.length) return l;
      [n[idx], n[j]] = [n[j], n[idx]];
      return n;
    });
  const addVar = () => {
    const free = NEXT_NAMES.find((n) => !names.includes(n)) ?? "k";
    setVariables((l) => [...l, defaultMathVar(free)]);
  };

  const hasRandom = mathTaskHasRandom({ variables });
  const hasErrors = varErrors.some(Boolean) || questionErrors.some(Boolean) || condErrors.length > 0;

  return (
    <Modal opened={opened} onClose={onClose} size="xl" title={<Text fw={600}>{t("Calculation tasks")}</Text>}>
      <Stack gap="sm">
        <Tabs defaultValue="questions" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="questions">{t("Tasks")}</Tabs.Tab>
            <Tabs.Tab value="numbers">{t("Random numbers")}</Tabs.Tab>
            <Tabs.Tab value="settings">{t("Settings")}</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="questions" pt="sm">
            <Stack gap="sm">
              <Text size="xs" c="dimmed">
                {t("Fixed task: just type it, e.g. 12 · 7 = with solution 84 (or 12 · 7). Random numbers: placeholders in curly braces, e.g. {a} · {b} = with solution a · b, letters under Random numbers.")}
              </Text>
              {questions.map((q, i) => (
                <div key={q.id} className={classes.questionCard}>
                  <Group gap="xs" align="flex-start" wrap="nowrap">
                    <Text size="sm" fw={600} w={22} pt={6}>
                      {i + 1}.
                    </Text>
                    <Stack gap={6} style={{ flex: 1 }}>
                      <Textarea
                        size="sm"
                        autosize
                        minRows={1}
                        label={t("Task text")}
                        placeholder={t("e.g. {a} · {b} =")}
                        value={q.text}
                        onChange={(e) => setQ(q.id, { text: e.currentTarget.value })}
                      />
                      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                        <TextInput
                          size="xs"
                          label={t("Solution (formula)")}
                          placeholder="a · b"
                          classNames={{ input: classes.mono }}
                          value={q.answer}
                          onChange={(e) => setQ(q.id, { answer: e.currentTarget.value })}
                        />
                        <TextInput
                          size="xs"
                          label={t("Unit")}
                          placeholder={t("e.g. cm, €")}
                          value={q.unit}
                          onChange={(e) => setQ(q.id, { unit: e.currentTarget.value })}
                        />
                        <Select
                          size="xs"
                          label={t("Round to")}
                          value={q.decimals === null ? "" : String(q.decimals)}
                          onChange={(v) => setQ(q.id, { decimals: v === "" || v === null ? null : Number(v) })}
                          allowDeselect={false}
                          comboboxProps={{ withinPortal: true }}
                          data={[
                            { value: "", label: t("Do not round") },
                            { value: "0", label: t("Whole numbers") },
                            { value: "1", label: t("1 decimal place") },
                            { value: "2", label: t("2 decimal places") },
                            { value: "3", label: t("3 decimal places") },
                          ]}
                        />
                        <NumberInput
                          size="xs"
                          label={t("Allowed deviation")}
                          decimalSeparator=","
                          min={0}
                          step={0.1}
                          value={q.tolerance}
                          onChange={(v) => setQ(q.id, { tolerance: Math.max(0, Number(v) || 0) })}
                        />
                      </SimpleGrid>
                      {questionErrors[i] && (
                        <Text size="xs" c="red">
                          {questionErrors[i]}
                        </Text>
                      )}
                    </Stack>
                    <Stack gap={2}>
                      <ActionIcon variant="subtle" color="gray" disabled={i === 0} onClick={() => moveQ(i, -1)} aria-label={t("Move up")}>
                        <IconArrowUp size={16} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        disabled={i === questions.length - 1}
                        onClick={() => moveQ(i, 1)}
                        aria-label={t("Move down")}
                      >
                        <IconArrowDown size={16} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        disabled={questions.length <= 1}
                        onClick={() => setQuestions((l) => l.filter((x) => x.id !== q.id))}
                        aria-label={t("Delete")}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Stack>
                  </Group>
                </div>
              ))}
              <Group gap="xs">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconPlus size={14} />}
                  disabled={questions.length >= MATHTASK_MAX_QUESTIONS}
                  onClick={() => setQuestions((l) => [...l, defaultMathQuestion()])}
                >
                  {t("Add task")}
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconListNumbers size={14} />}
                  disabled={questions.length >= MATHTASK_MAX_QUESTIONS}
                  onClick={() => setBulkOpen((o) => !o)}
                >
                  {t("Add several fixed tasks")}
                </Button>
              </Group>
              {bulkOpen && (
                <div className={classes.preview}>
                  <Textarea
                    label={t("Fixed tasks, one per line")}
                    inputWrapperOrder={["label", "input", "description", "error"]}
                  description={t("12 · 7 (solution is calculated) · 12 · 7 = 84 · word problem with solution after a bar: How many legs do 3 dogs have? | 12")}
                    placeholder={"125 + 378\n24 · 15 = 360\n3,5 kg + 1200 g in kg | 4,7 kg"}
                    autosize
                    minRows={4}
                    classNames={{ input: classes.mono }}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.currentTarget.value)}
                  />
                  {bulkErrors.length > 0 && (
                    <Text size="xs" c="red" mt={4}>
                      {t("Not understood (still in the field): {{lines}}", { lines: bulkErrors.join(" · ") })}
                    </Text>
                  )}
                  <Group justify="flex-end" mt="xs">
                    <Button size="xs" onClick={addBulk} disabled={!bulkText.trim()}>
                      {t("Add tasks")}
                    </Button>
                  </Group>
                </div>
              )}
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="numbers" pt="sm">
            <Stack gap="sm">
              <Text size="xs" c="dimmed">
                {t("Each letter gets a random number per person, or a fixed value that is the same for everyone. Formulas can use letters defined above, e.g. c = a · b for division tasks without remainder.")}
              </Text>
              {variables.map((v, i) => (
                <div key={v.id}>
                  <div className={classes.varRow}>
                    <TextInput
                      size="xs"
                      label={i === 0 ? t("Letter") : undefined}
                      value={v.name}
                      classNames={{ input: classes.mono }}
                      maxLength={3}
                      onChange={(e) => setVar(v.id, { name: e.currentTarget.value.trim() })}
                    />
                    <Select
                      size="xs"
                      label={i === 0 ? t("Type") : undefined}
                      value={v.kind}
                      onChange={(k) => k && setVar(v.id, { kind: k as MathVarKind })}
                      allowDeselect={false}
                      comboboxProps={{ withinPortal: true }}
                      data={[
                        { value: "range", label: t("Number range") },
                        { value: "list", label: t("List of values") },
                        { value: "fixed", label: t("Fixed value") },
                        { value: "formula", label: t("Formula") },
                      ]}
                    />
                    {v.kind === "range" ? (
                      <SimpleGrid cols={4} spacing={6}>
                        <NumberInput
                          size="xs"
                          label={i === 0 ? t("From") : undefined}
                          decimalSeparator=","
                          value={v.min}
                          onChange={(x) => setVar(v.id, { min: Number(x) || 0 })}
                        />
                        <NumberInput
                          size="xs"
                          label={i === 0 ? t("To") : undefined}
                          decimalSeparator=","
                          value={v.max}
                          onChange={(x) => setVar(v.id, { max: Number(x) || 0 })}
                        />
                        <NumberInput
                          size="xs"
                          label={i === 0 ? t("Step") : undefined}
                          decimalSeparator=","
                          min={0}
                          value={v.step}
                          onChange={(x) => setVar(v.id, { step: Math.abs(Number(x)) || 1 })}
                        />
                        <TextInput
                          size="xs"
                          label={i === 0 ? t("Except") : undefined}
                          placeholder="0"
                          value={v.exclude}
                          onChange={(e) => setVar(v.id, { exclude: e.currentTarget.value })}
                        />
                      </SimpleGrid>
                    ) : v.kind === "fixed" ? (
                      <TextInput
                        size="xs"
                        label={i === 0 ? t("Value") : undefined}
                        placeholder="12"
                        value={v.formula}
                        onChange={(e) => setVar(v.id, { formula: e.currentTarget.value })}
                      />
                    ) : v.kind === "list" ? (
                      <TextInput
                        size="xs"
                        label={i === 0 ? t("Values") : undefined}
                        placeholder="2; 3; 5; 7; 11"
                        value={v.list}
                        onChange={(e) => setVar(v.id, { list: e.currentTarget.value })}
                      />
                    ) : (
                      <TextInput
                        size="xs"
                        label={i === 0 ? t("Formula") : undefined}
                        placeholder="a · b"
                        classNames={{ input: classes.mono }}
                        value={v.formula}
                        onChange={(e) => setVar(v.id, { formula: e.currentTarget.value })}
                      />
                    )}
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      mt={i === 0 ? 22 : 2}
                      onClick={() => setVariables((l) => l.filter((x) => x.id !== v.id))}
                      aria-label={t("Delete")}
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </div>
                  {varErrors[i] && (
                    <Text size="xs" c="red" mt={2}>
                      {v.name || "?"}: {varErrors[i]}
                    </Text>
                  )}
                </div>
              ))}
              <Group>
                <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={addVar}>
                  {t("Add letter")}
                </Button>
              </Group>
              <Textarea
                label={t("Conditions")}
                inputWrapperOrder={["label", "input", "description", "error"]}
                  description={t("One per line, e.g. a > b (no negative results) or a ≠ b. New numbers are drawn until all conditions are met.")}
                placeholder={"a > b"}
                autosize
                minRows={2}
                classNames={{ input: classes.mono }}
                value={conditions}
                onChange={(e) => setConditions(e.currentTarget.value)}
              />
              {condErrors.map((e) => (
                <Text key={e} size="xs" c="red">
                  {e}
                </Text>
              ))}
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="settings" pt="sm">
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput label={t("Title")} placeholder={t("Calculation tasks")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
                <NumberInput
                  label={t("Rounds")}
                  inputWrapperOrder={["label", "input", "description", "error"]}
                  description={t("All tasks this many times, each with new numbers.")}
                  min={1}
                  max={MATHTASK_MAX_ROUNDS}
                  value={rounds}
                  onChange={(v) => setRounds(normalizeRounds(v))}
                  error={rounds > 1 && !hasRandom ? t("Without random numbers all rounds are the same.") : undefined}
                />
              </SimpleGrid>
              <Textarea
                label={t("Instructions")}
                placeholder={t("e.g. Calculate in your head and enter the results.")}
                autosize
                minRows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.currentTarget.value)}
              />
              <Fieldset legend={t("Saving answers")}>
                <Stack gap="sm">
                  <Select
                    value={saveMode}
                    onChange={(v) => v && setSaveMode(v as MathTaskSaveMode)}
                    allowDeselect={false}
                    comboboxProps={{ withinPortal: true }}
                    data={[
                      { value: "person", label: t("Per person (e.g. exercises, tests)") },
                      { value: "allEdit", label: t("For everyone: editing (everyone fills in together)") },
                      { value: "group", label: t("Per group (e.g. group work)") },
                      { value: "none", label: t("Do not save (e.g. repeated practice)") },
                      { value: "all", label: t("Do not save – solutions only") },
                    ]}
                    inputWrapperOrder={["label", "input", "description", "error"]}
                    description={
                      !loadGroups && saveMode !== "none" && saveMode !== "all"
                        ? t("In the app, answers stay on this device. On the server this setting applies.")
                        : saveMode === "all"
                          ? t("Nothing is saved. Everyone sees the solution right away, nobody fills anything in.")
                          : saveMode === "allEdit"
                            ? t("Everyone gets the same numbers and fills in the answers together.")
                            : saveMode === "group"
                              ? t("Each group gets its own numbers and shares the answers.")
                              : saveMode === "none"
                                ? t("Everyone gets their own numbers; nothing is stored.")
                                : t("Everyone gets their own numbers. You see all results via the chart icon.")
                    }
                  />
                  {saveMode === "group" && loadGroups && (
                    <MultiSelect
                      label={t("Groups")}
                      placeholder={groupIds.length ? undefined : t("All groups")}
                      inputWrapperOrder={["label", "input", "description", "error"]}
                  description={t("Leave empty to allow all groups.")}
                      data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
                      value={groupIds}
                      onChange={setGroupIds}
                      searchable
                      clearable
                      comboboxProps={{ withinPortal: true }}
                    />
                  )}
                </Stack>
              </Fieldset>
              <Fieldset legend={t("Help for readers")}>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                  <Switch label={t("May check their answers")} checked={allowCheck} onChange={(e) => setAllowCheck(e.currentTarget.checked)} />
                  <Switch label={t("May show the solution")} checked={allowSolution} onChange={(e) => setAllowSolution(e.currentTarget.checked)} />
                  <Switch
                    disabled={!hasRandom}
                    label={t("May get new numbers")}
                    description={t("Clears the answers. Good for practice, not for tests.")}
                    checked={allowNewNumbers}
                    onChange={(e) => setAllowNewNumbers(e.currentTarget.checked)}
                  />
                </SimpleGrid>
              </Fieldset>
            </Stack>
          </Tabs.Panel>
        </Tabs>

        <div className={classes.preview}>
          <Group justify="space-between" mb={4}>
            <Text size="sm" fw={600}>
              {t("Preview")}
            </Text>
            <Tooltip label={t("Try other numbers")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={!hasRandom}
                onClick={() => setPreviewSeed((s) => s + 1)}
                aria-label={t("Try other numbers")}
              >
                <IconDice5 size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>
          {preview.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t("No tasks yet.")}
            </Text>
          ) : (
            <Stack gap={2}>
              {preview.map((it, i) => (
                <Text key={it.key} size="sm">
                  {i + 1}. <MathText text={it.question.text || "…"} values={it.values} />{" "}
                  <span className={classes.solution}>
                    {/=\s*$/.test(it.text) ? "" : "= "}
                    {formatMathSolution(it.question, it.values)}
                  </span>
                </Text>
              ))}
              {preview[0]?.conditionFailed && (
                <Text size="xs" c="orange">
                  {t("The conditions could not be met with the number ranges. Check variables and conditions.")}
                </Text>
              )}
            </Stack>
          )}
        </div>

        <Group justify="space-between" mt="xs">
          <Text size="xs" c="dimmed">
            {t("{{count}} points in total", { count: questions.filter((q) => q.answer.trim()).length * rounds })}
          </Text>
          <Group>
            <Button variant="default" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button onClick={() => onSave(next())} disabled={hasErrors}>
              {t("Save")}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
