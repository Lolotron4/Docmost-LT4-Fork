// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Code-Blocks: Titel, Sprache, vorgegebene Eingaben,
 * Zeitlimit, was Lesende dürfen, und die Programmieraufgabe: Arbeitsauftrag,
 * Tests (sichtbar oder versteckt), Musterlösung und Abgabe.
 * Wird auch von der LT4-Docs-App genutzt (nur relative Importe). Versteckte
 * Tests, Musterlösung und Abgabe gibt es nur mit Server (Prop `server`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Divider,
  Group,
  Loader,
  Modal,
  MultiSelect,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCheck,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
  IconWand,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  CODE_RUN_STARTER,
  CODE_RUN_TIME_LIMITS,
  CODE_TASK_MAX_TESTS,
  CODE_TEST_TIME_LIMITS,
  codeRunSupportsCheck,
  codeTaskWithLegacyAsTest,
  formatCodePoints,
  normalizeCodeRunLanguage,
  normalizeCodeRunSettings,
  normalizeCodeRunTask,
  normalizeCodeTestPoints,
  type CodeRunAttributes,
  type CodeRunCompare,
  type CodeRunLanguage,
  type CodeTaskHidden,
  type CodeTaskSaveMode,
  type CodeTest,
} from "@docmost/editor-ext";
import CodeEditor from "./code-editor";
import BlocksEditor from "./blocks/blocks-editor";
import { CODE_RUN_LANGUAGE_OPTIONS } from "./code-run-languages";
import { CodeTestsAborted, runCodeTests, type CodeTestRun } from "./code-tests";
import { reasonText } from "./code-test-results";
import { loadSecret, rememberSecret, type CodeTaskServerApi } from "./code-task-types";
import classes from "./code-run.module.css";

type Props = {
  opened: boolean;
  attrs: CodeRunAttributes;
  /** Ausgabe des letzten erfolgreichen Laufs (zum Übernehmen als Lösung) */
  lastOutput: string | null;
  /** Nur Web: versteckte Tests + Musterlösung verschlüsseln, Gruppen laden */
  server?: CodeTaskServerApi | null;
  onClose: () => void;
  onSave: (next: Partial<CodeRunAttributes>) => void;
};

type EditTest = CodeTest & { hidden: boolean };

const newId = () => `t${Math.random().toString(36).slice(2, 8)}`;

const emptyTest = (hidden = false): EditTest => ({
  id: newId(),
  name: "",
  stdin: "",
  expectedOutput: "",
  compare: "trim",
  check: "",
  points: 1,
  hidden,
});

const strip = ({ hidden: _h, ...t }: EditTest): CodeTest => t;

const mono = { input: { fontFamily: "var(--mantine-font-family-monospace)" } };

const CHECK_PLACEHOLDER: Record<CodeRunLanguage, string> = {
  python: "assert_equal(quadrat(3), 9)\nassert quadrat(-2) == 4, \"Negative Zahlen\"",
  javascript: "assertEqual(quadrat(3), 9);\nassert(quadrat(-2) === 4, \"Negative Zahlen\");",
  html: "assert(document.querySelector(\"h1\"), \"Es fehlt eine Überschrift <h1>\");\ndocument.getElementById(\"knopf\").click();\nassertEqual(document.getElementById(\"anzeige\").textContent, \"1\");",
  blocks: "assertEqual(lt4Stage.x(), 0);\nassert(punkte > 10, \"Zu wenig Punkte\");",
  c: "",
  cpp: "",
  rust: "",
};

export default function CodeRunEditModal({ opened, attrs, lastOutput, server, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const s0 = normalizeCodeRunSettings(attrs.settings);
  const t0 = useMemo(() => codeTaskWithLegacyAsTest(normalizeCodeRunTask(attrs.task), attrs.stdin || ""), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [title, setTitle] = useState(attrs.title || "");
  const [language, setLanguage] = useState<CodeRunLanguage>(normalizeCodeRunLanguage(attrs.language));
  const [stdin, setStdin] = useState(attrs.stdin || "");
  const [settings, setSettings] = useState(s0);
  const [instruction, setInstruction] = useState(t0.instruction);
  const [expected, setExpected] = useState(t0.expectedOutput);
  const [compare, setCompare] = useState<CodeRunCompare>(t0.compare);
  const [tests, setTests] = useState<EditTest[]>(() => t0.tests.map((x) => ({ ...x, hidden: false })));
  const [submit, setSubmit] = useState(t0.submit);
  const [saveMode, setSaveMode] = useState<CodeTaskSaveMode>(t0.saveMode);
  const [groupIds, setGroupIds] = useState<string[]>(t0.groupIds);
  const [showDetails, setShowDetails] = useState(t0.showDetails);
  const [testTimeLimit, setTestTimeLimit] = useState(t0.testTimeLimitSec);
  const [solution, setSolution] = useState("");
  const [tab, setTab] = useState<string | null>(t0.tests.length || t0.hidden.count || t0.submit ? "task" : "general");

  // Versteckte Tests + Musterlösung vom Server holen
  const [secretState, setSecretState] = useState<"none" | "loading" | "ready" | "error">(
    t0.hidden.sealed ? (server ? "loading" : "error") : "ready",
  );
  const initialSecret = useRef<string>(JSON.stringify({ tests: [], solution: "" }));
  useEffect(() => {
    if (!t0.hidden.sealed || !server) return;
    let alive = true;
    loadSecret(server, attrs.codeId || "", t0.hidden.sealed).then(
      (secret) => {
        if (!alive) return;
        initialSecret.current = JSON.stringify({ tests: secret.tests, solution: secret.solution });
        setTests((prev) => [...prev, ...secret.tests.map((x) => ({ ...x, hidden: true }))]);
        setSolution(secret.solution);
        setSecretState("ready");
      },
      () => alive && setSecretState("error"),
    );
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const secretEditable = !!server && secretState === "ready";

  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => server!.loadGroups(),
    enabled: opened && saveMode === "group" && !!server,
  });

  /* ------------------------------------------------ Musterlösung prüfen */

  const [checking, setChecking] = useState<{ stop: () => void; done: number; total: number } | null>(null);
  const [checkResults, setCheckResults] = useState<Record<string, CodeTestRun>>({});
  const [checkError, setCheckError] = useState("");
  const runWithSolution = async (only?: EditTest, takeOutput = false) => {
    const list = only ? [only] : tests;
    if (!solution.trim() || !list.length) return;
    setCheckError("");
    const prepared = list.map((x) => (takeOutput ? { ...strip(x), expectedOutput: "", check: "" } : strip(x)));
    const handle = runCodeTests({
      language,
      code: solution,
      tests: prepared,
      timeLimitSec: testTimeLimit,
      onProgress: (done, total) => setChecking((c) => (c ? { ...c, done, total } : c)),
    });
    setChecking({ stop: handle.stop, done: 0, total: list.length });
    try {
      const results = await handle.promise;
      if (takeOutput) {
        const byId = new Map(results.map((r) => [r.id, r]));
        setTests((prev) =>
          prev.map((x) => {
            const r = byId.get(x.id);
            return r && r.reason === "ok" ? { ...x, expectedOutput: r.output ?? "" } : x;
          }),
        );
        const failed = results.find((r) => r.reason !== "ok");
        if (failed) setCheckError(`${t("The sample solution failed")}: ${reasonText(t, failed)}${failed.message ? `\n${failed.message}` : ""}`);
        setCheckResults((prev) => {
          const next = { ...prev };
          results.forEach((r) => delete next[r.id]);
          return next;
        });
      } else {
        setCheckResults((prev) => ({ ...prev, ...Object.fromEntries(results.map((r) => [r.id, r])) }));
      }
    } catch (e) {
      if (e instanceof CodeTestsAborted && e.reason === "load") setCheckError(t("Could not start"));
    } finally {
      setChecking(null);
    }
  };
  const fillAllExpected = () => {
    const targets = tests.filter((x) => !x.check.trim() && !x.expectedOutput.trim());
    if (!targets.length) return;
    // nacheinander, aber als ein Lauf
    (async () => {
      for (const x of targets) {
        await runWithSolution(x, true);
      }
    })();
  };

  /* ---------------------------------------------------------- Speichern */

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const updateTest = (id: string, patch: Partial<EditTest>) => {
    setTests((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setCheckResults((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const save = async () => {
    setSaveError("");
    const visible = tests.filter((x) => !x.hidden).map(strip);
    const hiddenList = tests.filter((x) => x.hidden).map(strip);
    let hidden: CodeTaskHidden = t0.hidden;
    if (secretEditable) {
      const now = JSON.stringify({ tests: hiddenList, solution });
      if (now !== initialSecret.current) {
        setSaving(true);
        try {
          hidden = await server!.seal({ tests: hiddenList, solution });
          rememberSecret(hidden.sealed, { tests: hiddenList, solution });
        } catch {
          setSaving(false);
          setSaveError(t("Hidden tests could not be saved. Please try again."));
          return;
        }
        setSaving(false);
      }
    }
    const oldLang = normalizeCodeRunLanguage(attrs.language);
    const oldCode = attrs.code || "";
    // Neue Sprache: Beispiel übernehmen, wenn der Code noch das alte Beispiel ist
    // oder Blöcke und Text gewechselt werden (nicht ineinander umwandelbar)
    const takeStarter =
      language !== oldLang && (!oldCode.trim() || oldCode === CODE_RUN_STARTER[oldLang] || language === "blocks" || oldLang === "blocks");
    onSave({
      title: title.trim(),
      language,
      ...(takeStarter ? { code: CODE_RUN_STARTER[language] } : {}),
      stdin,
      settings,
      task: {
        instruction,
        expectedOutput: visible.length || hidden.count ? "" : expected,
        compare,
        tests: visible,
        hidden,
        submit: submit && !!server,
        saveMode,
        groupIds: saveMode === "group" ? groupIds : [],
        showDetails,
        testTimeLimitSec: testTimeLimit,
      },
    });
  };

  const totalPoints = tests.reduce((s, x) => s + x.points, 0) + (secretState === "error" ? t0.hidden.points : 0);
  const hiddenCount = tests.filter((x) => x.hidden).length;

  return (
    <Modal opened={opened} onClose={onClose} title={t("Code block settings")} size="xl">
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List mb="md">
          <Tabs.Tab value="general">{t("General")}</Tabs.Tab>
          <Tabs.Tab value="task">
            {t("Task & tests")}
            {tests.length ? (
              <Badge size="xs" variant="light" ml={6}>
                {tests.length}
              </Badge>
            ) : null}
          </Tabs.Tab>
          {server && <Tabs.Tab value="submit">{t("Submission")}</Tabs.Tab>}
        </Tabs.List>

        <Tabs.Panel value="general">
          <Stack gap="md">
            <TextInput
              label={t("Title")}
              placeholder={t("e.g. Exercise 1: Multiplication table")}
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
              data-autofocus
            />
            <div>
              <Text size="sm" fw={500} mb={4}>
                {t("Language")}
              </Text>
              <Select
                value={language}
                onChange={(v) => v && setLanguage(v as CodeRunLanguage)}
                data={CODE_RUN_LANGUAGE_OPTIONS(t)}
                allowDeselect={false}
                comboboxProps={{ withinPortal: true }}
                aria-label={t("Language")}
                w={260}
              />
              {language !== normalizeCodeRunLanguage(attrs.language) && (language === "blocks" || normalizeCodeRunLanguage(attrs.language) === "blocks") && (
                <Text size="xs" c="orange" mt={4}>
                  {t("Text code and block programs cannot be converted into each other. The block gets the example of the new language.")}
                </Text>
              )}
            </div>
            <Textarea
              label={t("Preset inputs")}
              description={t("One per line. input() / prompt() take them in order; if they run out, the program asks.")}
              value={stdin}
              onChange={(e) => setStdin(e.currentTarget.value)}
              autosize
              minRows={2}
              maxRows={8}
              styles={mono}
            />
            <Select
              label={t("Time limit")}
              description={t("Stops endless loops automatically.")}
              value={String(settings.timeLimitSec)}
              onChange={(v) => v && setSettings({ ...settings, timeLimitSec: Number(v) })}
              data={CODE_RUN_TIME_LIMITS.map((n) => ({
                value: String(n),
                label: n < 60 ? t("{{n}} seconds", { n }) : t("{{n}} minutes", { n: n / 60 }),
              }))}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
            />
            <Switch
              label={t("Readers may change the code")}
              description={t("Everyone gets their own copy to try things out; it is saved only in their browser.")}
              checked={settings.readerEdit}
              onChange={(e) => setSettings({ ...settings, readerEdit: e.currentTarget.checked })}
            />
            <Switch
              label={t("Show line numbers")}
              checked={settings.lineNumbers}
              onChange={(e) => setSettings({ ...settings, lineNumbers: e.currentTarget.checked })}
            />
            <Switch
              label={t("Hide code for readers")}
              description={t("Readers only see the Run button and the output (they can show the code).")}
              checked={settings.hideCode}
              onChange={(e) => setSettings({ ...settings, hideCode: e.currentTarget.checked })}
            />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="task">
          <Stack gap="md">
            <Textarea
              label={t("Instructions")}
              placeholder={t("e.g. Write a function quadrat(x) that returns the square of x.")}
              value={instruction}
              onChange={(e) => setInstruction(e.currentTarget.value)}
              autosize
              minRows={2}
              maxRows={6}
            />
            <Text size="xs" c="dimmed" mt={-8}>
              {t("The code in the block is the starting code for your students.")}
            </Text>

            {server && (
              <div>
                <Group justify="space-between" mb={4}>
                  <Text size="sm" fw={500}>
                    {t("Sample solution")}
                  </Text>
                  <Group gap={6}>
                    <Button size="compact-xs" variant="subtle" onClick={() => setSolution(attrs.code || "")} disabled={!secretEditable}>
                      {t("Use the code of the block")}
                    </Button>
                  </Group>
                </Group>
                <Text size="xs" c="dimmed" mb={6}>
                  {t("Only visible for people who can edit the page (stored encrypted). Use it to check your tests and to fill in expected outputs.")}
                </Text>
                {secretState === "loading" ? (
                  <Loader size="sm" />
                ) : (
                  language === "blocks" ? (
                    <BlocksEditor value={solution} onChange={setSolution} readOnly={!secretEditable} height={360} ariaLabel={t("Sample solution")} />
                  ) : (
                    <div className="ProseMirror" style={{ padding: 0, minHeight: 0 }}>
                      <CodeEditor
                        value={solution}
                        onChange={setSolution}
                        language={language}
                        readOnly={!secretEditable}
                        lineNumbers
                        ariaLabel={t("Sample solution")}
                      />
                    </div>
                  )
                )}
              </div>
            )}

            {secretState === "error" && t0.hidden.count > 0 && (
              <Alert color="yellow" variant="light" p="xs">
                <Text size="sm">
                  {server
                    ? t("{{count}} hidden tests could not be loaded (is the page saved?). They stay unchanged.", { count: t0.hidden.count })
                    : t("{{count}} hidden tests can only be edited on the server. They stay unchanged.", { count: t0.hidden.count })}
                </Text>
              </Alert>
            )}

            <Divider
              label={
                <Group gap={6}>
                  <Text size="sm" fw={500}>
                    {t("Tests")}
                  </Text>
                  {tests.length > 0 && (
                    <Text size="xs" c="dimmed">
                      {t("{{count}} tests", { count: tests.length })}
                      {hiddenCount ? ` · ${t("{{count}} hidden", { count: hiddenCount })}` : ""} ·{" "}
                      {t("{{n}} points", { n: formatCodePoints(totalPoints) })}
                    </Text>
                  )}
                </Group>
              }
              labelPosition="left"
            />
            <Text size="xs" c="dimmed" mt={-8}>
              {t("A test passes if the program runs without errors, the output matches (if given) and the check code raises no error. Students can run visible tests themselves; hidden tests only run when you check the submissions.")}
            </Text>

            {tests.map((test, index) => (
              <TestCard
                key={test.id}
                test={test}
                index={index}
                language={language}
                hiddenAllowed={secretEditable}
                result={checkResults[test.id]}
                canRunSolution={!!solution.trim() && !checking}
                onChange={(patch) => updateTest(test.id, patch)}
                onDelete={() => setTests((prev) => prev.filter((x) => x.id !== test.id))}
                onDuplicate={() =>
                  setTests((prev) => {
                    const i = prev.findIndex((x) => x.id === test.id);
                    const copy = { ...test, id: newId(), name: test.name ? `${test.name} (2)` : "" };
                    return [...prev.slice(0, i + 1), copy, ...prev.slice(i + 1)];
                  })
                }
                onTakeOutput={() => runWithSolution(test, true)}
              />
            ))}

            <Group gap="xs">
              <Button
                size="xs"
                variant="light"
                leftSection={<IconPlus size={14} />}
                onClick={() => setTests((prev) => [...prev, emptyTest(false)])}
                disabled={tests.length >= CODE_TASK_MAX_TESTS}
              >
                {t("Add test")}
              </Button>
              {secretEditable && (
                <Button
                  size="xs"
                  variant="light"
                  color="gray"
                  leftSection={<IconEyeOff size={14} />}
                  onClick={() => setTests((prev) => [...prev, emptyTest(true)])}
                  disabled={tests.length >= CODE_TASK_MAX_TESTS}
                >
                  {t("Add hidden test")}
                </Button>
              )}
              {server && tests.length > 0 && (
                <>
                  {checking ? (
                    <Button size="xs" color="red" variant="light" onClick={checking.stop} leftSection={<Loader size={12} color="red" />}>
                      {t("Stop")} ({checking.done}/{checking.total})
                    </Button>
                  ) : (
                    <Tooltip label={solution.trim() ? t("Runs all tests with the sample solution") : t("Enter a sample solution first")} withinPortal>
                      <Button
                        size="xs"
                        variant="light"
                        color="green"
                        leftSection={<IconPlayerPlay size={14} />}
                        onClick={() => runWithSolution()}
                        disabled={!solution.trim()}
                      >
                        {t("Check tests with the sample solution")}
                      </Button>
                    </Tooltip>
                  )}
                  <Tooltip label={t("Fills in the expected output of all tests that have neither output nor check code")} withinPortal>
                    <Button
                      size="xs"
                      variant="subtle"
                      leftSection={<IconWand size={14} />}
                      onClick={fillAllExpected}
                      disabled={!solution.trim() || !!checking}
                    >
                      {t("Fill in expected outputs")}
                    </Button>
                  </Tooltip>
                </>
              )}
            </Group>
            {checkError && (
              <Alert color="red" variant="light" p="xs" withCloseButton onClose={() => setCheckError("")}>
                <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                  {checkError}
                </Text>
              </Alert>
            )}

            {tests.length === 0 && (
              <>
                <Divider label={t("Simple check without tests")} labelPosition="left" />
                <Textarea
                  label={t("Expected output")}
                  description={t("If filled in, the output is checked after every run (correct / not yet). Leave empty for no check.")}
                  value={expected}
                  onChange={(e) => setExpected(e.currentTarget.value)}
                  autosize
                  minRows={3}
                  maxRows={12}
                  styles={mono}
                />
                {lastOutput !== null && (
                  <Group>
                    <Button size="xs" variant="light" onClick={() => setExpected(lastOutput)}>
                      {t("Use the output of the last run")}
                    </Button>
                  </Group>
                )}
                <Select
                  label={t("Comparison")}
                  value={compare}
                  onChange={(v) => v && setCompare(v as CodeRunCompare)}
                  data={compareOptions(t)}
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: true }}
                />
              </>
            )}

            <Group grow align="flex-start">
              <Select
                label={t("Time limit per test")}
                value={String(testTimeLimit)}
                onChange={(v) => v && setTestTimeLimit(Number(v))}
                data={CODE_TEST_TIME_LIMITS.map((n) => ({ value: String(n), label: t("{{n}} seconds", { n }) }))}
                allowDeselect={false}
                comboboxProps={{ withinPortal: true }}
              />
              <Switch
                mt={28}
                label={t("Show expected output to students")}
                description={t("For visible tests that fail")}
                checked={showDetails}
                onChange={(e) => setShowDetails(e.currentTarget.checked)}
              />
            </Group>
          </Stack>
        </Tabs.Panel>

        {server && (
          <Tabs.Panel value="submit">
            <Stack gap="md">
              <Switch
                label={t("Students submit their program")}
                description={t("Code is saved automatically and submitted with one click. You check all submissions with all tests (including hidden ones), the points appear in the grade overview.")}
                checked={submit}
                onChange={(e) => setSubmit(e.currentTarget.checked)}
              />
              {submit && (
                <>
                  <SegmentedControl
                    value={saveMode}
                    onChange={(v) => setSaveMode(v as CodeTaskSaveMode)}
                    data={[
                      { value: "person", label: t("Per person") },
                      { value: "group", label: t("Per group (e.g. group work)") },
                    ]}
                  />
                  <Text size="xs" c="dimmed" mt={-8}>
                    {saveMode === "group"
                      ? t("Each group works on one program together and submits it once.")
                      : t("Everyone submits their own program.")}
                  </Text>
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
                  {totalPoints <= 0 && (
                    <Alert color="yellow" variant="light" p="xs">
                      <Text size="sm">{t("Add tests with points so that submissions can be graded.")}</Text>
                    </Alert>
                  )}
                  <Text size="sm">
                    {t("Maximum: {{n}} points (sum of the points of all tests)", { n: formatCodePoints(totalPoints) })}
                  </Text>
                </>
              )}
            </Stack>
          </Tabs.Panel>
        )}
      </Tabs>

      {saveError && (
        <Alert color="red" variant="light" p="xs" mt="md">
          <Text size="sm">{saveError}</Text>
        </Alert>
      )}
      <Group justify="flex-end" mt="lg">
        <Button variant="default" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button onClick={save} loading={saving} disabled={secretState === "loading"}>
          {t("Save")}
        </Button>
      </Group>
    </Modal>
  );
}

function compareOptions(t: (k: string) => string) {
  return [
    { value: "trim", label: t("Same lines (ignores spaces at line ends and empty lines at the end)") },
    { value: "exact", label: t("Exactly the same") },
    { value: "contains", label: t("Output contains the expected text") },
  ];
}

function TestCard({
  test,
  index,
  language,
  hiddenAllowed,
  result,
  canRunSolution,
  onChange,
  onDelete,
  onDuplicate,
  onTakeOutput,
}: {
  test: EditTest;
  index: number;
  language: CodeRunLanguage;
  hiddenAllowed: boolean;
  result?: CodeTestRun;
  canRunSolution: boolean;
  onChange: (patch: Partial<EditTest>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onTakeOutput: () => void;
}) {
  const { t } = useTranslation();
  const [showCheck, setShowCheck] = useState(!!test.check);
  return (
    <div className={`${classes.testCard} ${test.hidden ? classes.testCardHidden : ""}`}>
      <Group gap="xs" wrap="nowrap" mb={6}>
        <Text size="sm" fw={600} miw={56}>
          {t("Test {{n}}", { n: index + 1 })}
        </Text>
        <TextInput
          size="xs"
          style={{ flex: 1 }}
          placeholder={t("Name (optional), e.g. negative numbers")}
          value={test.name}
          onChange={(e) => onChange({ name: e.currentTarget.value })}
        />
        <NumberInput
          size="xs"
          w={90}
          min={0}
          max={100}
          step={0.5}
          decimalScale={1}
          suffix={` ${t("P.")}`}
          value={test.points}
          onChange={(v) => onChange({ points: normalizeCodeTestPoints(v, 0) })}
          aria-label={t("Points")}
        />
        <Tooltip
          label={
            hiddenAllowed
              ? test.hidden
                ? t("Hidden: students do not see this test")
                : t("Visible: students can run this test")
              : t("Hidden tests are only available on the server")
          }
          withinPortal
        >
          <ActionIcon
            variant={test.hidden ? "filled" : "light"}
            color={test.hidden ? "dark" : "gray"}
            onClick={() => hiddenAllowed && onChange({ hidden: !test.hidden })}
            disabled={!hiddenAllowed && !test.hidden}
            aria-label={test.hidden ? t("Hidden") : t("Visible")}
          >
            {test.hidden ? <IconEyeOff size={16} /> : <IconEye size={16} />}
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Duplicate")} withinPortal>
          <ActionIcon variant="subtle" color="gray" onClick={onDuplicate} aria-label={t("Duplicate")}>
            <IconCopy size={16} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Delete")} withinPortal>
          <ActionIcon variant="subtle" color="red" onClick={onDelete} aria-label={t("Delete")}>
            <IconTrash size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
      <Group grow align="flex-start" gap="xs">
        <Textarea
          size="xs"
          label={t("Inputs")}
          description={t("One per line")}
          value={test.stdin}
          onChange={(e) => onChange({ stdin: e.currentTarget.value })}
          autosize
          minRows={2}
          maxRows={8}
          styles={mono}
        />
        <Textarea
          size="xs"
          label={t("Expected output")}
          description={t("Empty = output does not matter")}
          value={test.expectedOutput}
          onChange={(e) => onChange({ expectedOutput: e.currentTarget.value })}
          autosize
          minRows={2}
          maxRows={8}
          styles={mono}
        />
      </Group>
      <Group gap="xs" mt={6} wrap="wrap">
        {test.expectedOutput.trim() && (
          <Select
            size="xs"
            w={330}
            value={test.compare}
            onChange={(v) => v && onChange({ compare: v as CodeRunCompare })}
            data={compareOptions(t)}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
            aria-label={t("Comparison")}
          />
        )}
        <Tooltip label={t("Runs the sample solution with these inputs and uses its output")} withinPortal>
          <Button size="compact-xs" variant="subtle" onClick={onTakeOutput} disabled={!canRunSolution}>
            {t("Output of the sample solution")}
          </Button>
        </Tooltip>
        {!showCheck && codeRunSupportsCheck(language) && (
          <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => setShowCheck(true)}>
            {t("Check code")}
          </Button>
        )}
        {result && (
          <Badge
            color={result.passed ? "green" : "red"}
            variant="light"
            leftSection={result.passed ? <IconCheck size={12} /> : <IconX size={12} />}
          >
            {result.passed ? t("Sample solution passes") : reasonText(t, result)}
          </Badge>
        )}
      </Group>
      {result && !result.passed && result.message && (
        <Text size="xs" c="red" mt={4} style={{ whiteSpace: "pre-wrap", fontFamily: "var(--mantine-font-family-monospace)" }}>
          {result.message}
        </Text>
      )}
      {showCheck && codeRunSupportsCheck(language) && (
        <Textarea
          size="xs"
          mt={6}
          label={t("Check code")}
          description={
            language === "python"
              ? t("Runs after the program. Use assert or assert_equal(actual, expected) to test functions.")
              : language === "html"
                ? t("JavaScript that runs in the finished page. Use document.querySelector(…), assert(condition) and assertEqual(actual, expected).")
                : language === "blocks"
                  ? t("JavaScript that runs after the block program. Variables have their block names; lt4Stage.x(), lt4Stage.y() and lt4Stage.direction() give the position of the sprite.")
                  : t("Runs after the program. Use assert(condition) or assertEqual(actual, expected) to test functions.")
          }
          placeholder={CHECK_PLACEHOLDER[language]}
          value={test.check}
          onChange={(e) => onChange({ check: e.currentTarget.value })}
          autosize
          minRows={2}
          maxRows={10}
          styles={mono}
        />
      )}
    </div>
  );
}
