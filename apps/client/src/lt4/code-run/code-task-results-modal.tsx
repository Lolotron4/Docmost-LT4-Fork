// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ergebnisübersicht einer Programmieraufgabe (nur Web, Schreibrecht nötig).
 * "Alle prüfen" lässt jede offene Abgabe im eigenen Browser gegen alle Tests
 * laufen (auch die versteckten); der Server rechnet daraus die Punkte. Danach
 * lassen sich Punkte anpassen, Feedback geben oder Abgaben zur Überarbeitung
 * zurückgeben.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  NumberInput,
  Progress,
  ScrollArea,
  Stack,
  Table,
  Text,
  Textarea,
} from "@mantine/core";
import { IconArrowBackUp, IconCheck, IconPlayerPlay, IconRefresh, IconTrash } from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  CODE_TASK_MAX_FEEDBACK_LENGTH,
  formatCodePoints,
  type CodeRunLanguage,
  type CodeRunTask,
  type CodeTest,
} from "@docmost/editor-ext";
import CodeEditor from "./code-editor";
import CodeTestResults from "./code-test-results";
import { CodeTestsAborted, compactResults, runCodeTests, type CodeTestRun } from "./code-tests";
import { loadSecret, type CodeTaskServerApi } from "./code-task-types";
import {
  CODE_STATUS_INFO,
  codeTaskResultsKey,
  getCodeTaskResults,
  gradeCodeSubmission,
  resetCodeSubmission,
  type ICodeSubmissionRow,
} from "./code-task-service";

type Props = {
  opened: boolean;
  onClose: () => void;
  pageId: string;
  codeId: string;
  title: string;
  language: CodeRunLanguage;
  task: CodeRunTask;
  server: CodeTaskServerApi;
};

export default function CodeTaskResultsModal({ opened, onClose, pageId, codeId, title, language, task, server }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "de-DE";
  const queryClient = useQueryClient();
  const results = useQuery({
    queryKey: codeTaskResultsKey(pageId, codeId),
    queryFn: () => getCodeTaskResults(pageId, codeId),
    enabled: opened,
  });
  const [hidden, setHidden] = useState<CodeTest[] | null>(task.hidden.sealed ? null : []);
  const [hiddenError, setHiddenError] = useState(false);
  useEffect(() => {
    if (!task.hidden.sealed) return;
    loadSecret(server, codeId, task.hidden.sealed).then(
      (s) => setHidden(s.tests),
      () => setHiddenError(true),
    );
  }, [task.hidden.sealed]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = results.data?.rows ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const current = rows.find((r) => r.scopeKey === selected) ?? null;
  const [notify, setNotify] = useState(true);
  const [run, setRun] = useState<{ label: string; done: number; total: number; stop: () => void } | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: codeTaskResultsKey(pageId, codeId) });
    queryClient.invalidateQueries({ queryKey: ["lt4-code-task-mine", pageId] });
  };

  /** Eine Abgabe prüfen: alle Tests im Browser, Ergebnis an den Server. */
  const checkOne = async (row: ICodeSubmissionRow, onProgress?: (done: number, total: number) => void) => {
    const handle = runCodeTests({
      language,
      code: row.code,
      tests: task.tests,
      hiddenTests: hidden ?? [],
      timeLimitSec: task.testTimeLimitSec,
      onProgress: (done, total) => onProgress?.(done, total),
    });
    return {
      stop: handle.stop,
      promise: handle.promise.then((res) =>
        gradeCodeSubmission({
          pageId,
          codeId,
          scopeKey: row.scopeKey,
          action: "check",
          code: row.code,
          results: compactResults(res),
          notify,
        }),
      ),
    };
  };

  const checkMany = async (list: ICodeSubmissionRow[]) => {
    if (!list.length || hidden === null) return;
    let stopped = false;
    let stopCurrent: () => void = () => undefined;
    setRun({
      label: "",
      done: 0,
      total: list.length,
      stop: () => {
        stopped = true;
        stopCurrent();
      },
    });
    let failed = 0;
    for (let i = 0; i < list.length && !stopped; i++) {
      const row = list[i];
      setRun((r) => (r ? { ...r, label: row.label ?? "", done: i } : r));
      try {
        const h = await checkOne(row);
        stopCurrent = h.stop;
        await h.promise;
      } catch (e) {
        if (e instanceof CodeTestsAborted) {
          if (e.reason === "stopped") break;
          notifications.show({ color: "red", message: t("Could not start") });
          break;
        }
        failed++;
      }
    }
    setRun(null);
    refresh();
    if (failed) notifications.show({ color: "orange", message: t("{{count}} submissions could not be checked (changed in the meantime?).", { count: failed }) });
  };

  const open = rows.filter((r) => r.status === "submitted");
  const date = (v: string | null) => (v ? new Date(v).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" }) : "–");
  const maxPoints = results.data?.maxPoints ?? 0;
  const testCount = task.tests.length + (hidden?.length ?? task.hidden.count);

  return (
    <Modal opened={opened} onClose={onClose} size="90%" title={`${t("Submissions")}: ${title || t("Programming task")}`}>
      {results.isLoading ? (
        <Loader />
      ) : (
        <Stack gap="sm">
          {hiddenError && (
            <Alert color="red" variant="light" p="xs">
              <Text size="sm">{t("The hidden tests could not be loaded (is the page saved?). Checking is not possible right now.")}</Text>
            </Alert>
          )}
          <Group justify="space-between">
            <Group gap="xs">
              <Badge variant="light">{t("{{count}} tests", { count: testCount })}</Badge>
              <Badge variant="light" color="gray">
                {t("{{n}} points", { n: formatCodePoints(maxPoints) })}
              </Badge>
              <Text size="sm" c="dimmed">
                {t("{{count}} waiting to be checked", { count: open.length })}
              </Text>
            </Group>
            <Group gap="xs">
              <Checkbox size="xs" label={t("Notify students")} checked={notify} onChange={(e) => setNotify(e.currentTarget.checked)} />
              {run ? (
                <Button size="xs" color="red" variant="light" onClick={run.stop} leftSection={<Loader size={12} color="red" />}>
                  {t("Stop")} ({run.done + 1}/{run.total})
                </Button>
              ) : (
                <>
                  <Button
                    size="xs"
                    leftSection={<IconPlayerPlay size={14} />}
                    onClick={() => checkMany(open)}
                    disabled={!open.length || hidden === null}
                  >
                    {t("Check all open submissions")}
                  </Button>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconRefresh size={14} />}
                    onClick={() => checkMany(rows.filter((r) => r.status === "submitted" || r.status === "graded"))}
                    disabled={!rows.length || hidden === null}
                  >
                    {t("Check all again")}
                  </Button>
                </>
              )}
            </Group>
          </Group>
          {run && (
            <div>
              <Text size="xs" c="dimmed">
                {t("Checking {{name}}…", { name: run.label })}
              </Text>
              <Progress value={(run.done / run.total) * 100} size="sm" animated />
            </div>
          )}

          <ScrollArea.Autosize mah={320}>
            <Table highlightOnHover verticalSpacing={6} striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{results.data?.mode === "group" ? t("Group") : t("Name")}</Table.Th>
                  <Table.Th>{t("Status")}</Table.Th>
                  <Table.Th>{t("Submitted")}</Table.Th>
                  <Table.Th>{t("Tests")}</Table.Th>
                  <Table.Th>{t("Points")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((r) => {
                  const info = CODE_STATUS_INFO[r.status];
                  const passed = r.results?.filter((x) => x.passed).length ?? null;
                  const selfPassed = r.selfResults?.filter((x) => x.passed).length ?? null;
                  return (
                    <Table.Tr
                      key={r.scopeKey}
                      onClick={() => setSelected(r.scopeKey === selected ? null : r.scopeKey)}
                      style={{ cursor: "pointer" }}
                      bg={r.scopeKey === selected ? "var(--mantine-primary-color-light)" : undefined}
                    >
                      <Table.Td>
                        <Group gap={6} wrap="nowrap">
                          {r.kind === "person" && <Avatar src={r.avatarUrl} size={22} name={r.label ?? ""} color="initials" />}
                          <Text size="sm">{r.label ?? t("Unknown")}</Text>
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Badge size="sm" color={info.color} variant="light">
                          {t(info.label)}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Text size="xs">{date(r.submittedAt)}</Text>
                      </Table.Td>
                      <Table.Td>
                        {passed !== null && r.results ? (
                          <Text size="sm" c={passed === r.results.length ? "green" : undefined}>
                            {passed}/{r.results.length}
                          </Text>
                        ) : selfPassed !== null && r.selfResults?.length ? (
                          <Text size="xs" c="dimmed">
                            {t("{{passed}}/{{total}} visible (own run)", { passed: selfPassed, total: r.selfResults.length })}
                          </Text>
                        ) : (
                          <Text size="sm" c="dimmed">
                            –
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" fw={r.status === "graded" ? 600 : undefined}>
                          {r.points !== null ? `${formatCodePoints(r.points)} / ${formatCodePoints(r.maxPoints ?? maxPoints)}` : "–"}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
                {!rows.length && (
                  <Table.Tr>
                    <Table.Td colSpan={5}>
                      <Text size="sm" c="dimmed">
                        {t("No submissions yet.")}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>

          {!!results.data?.missing?.length && (
            <Text size="xs" c="dimmed">
              {t("Not submitted yet")}: {results.data.missing.map((m) => m.name ?? "?").join(", ")}
            </Text>
          )}

          {current && (
            <SubmissionDetail
              key={`${current.scopeKey}:${current.updatedAt}:${current.gradedAt}`}
              row={current}
              language={language}
              task={task}
              hidden={hidden}
              maxPoints={maxPoints}
              notify={notify}
              pageId={pageId}
              codeId={codeId}
              busy={!!run}
              onCheck={async () => {
                if (hidden === null) return;
                setRun({ label: current.label ?? "", done: 0, total: 1, stop: () => undefined });
                try {
                  const h = await checkOne(current);
                  setRun((r) => (r ? { ...r, stop: h.stop } : r));
                  await h.promise;
                } catch (e: any) {
                  if (!(e instanceof CodeTestsAborted && e.reason === "stopped")) {
                    notifications.show({ color: "red", message: e?.response?.data?.message || t("Could not check") });
                  }
                } finally {
                  setRun(null);
                  refresh();
                }
              }}
              onChanged={refresh}
            />
          )}
        </Stack>
      )}
    </Modal>
  );
}

function SubmissionDetail({
  row,
  language,
  task,
  hidden,
  maxPoints,
  notify,
  pageId,
  codeId,
  busy,
  onCheck,
  onChanged,
}: {
  row: ICodeSubmissionRow;
  language: CodeRunLanguage;
  task: CodeRunTask;
  hidden: CodeTest[] | null;
  maxPoints: number;
  notify: boolean;
  pageId: string;
  codeId: string;
  busy: boolean;
  onCheck: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [points, setPoints] = useState<number | string>(row.points ?? row.autoPoints ?? "");
  const [feedback, setFeedback] = useState(row.feedback ?? "");
  const [saving, setSaving] = useState(false);
  const shown = useMemo(() => (row.results ?? row.selfResults ?? null) as CodeTestRun[] | null, [row]);

  const act = async (action: "grade" | "return" | "reopen" | "comment") => {
    setSaving(true);
    try {
      await gradeCodeSubmission({
        pageId,
        codeId,
        scopeKey: row.scopeKey,
        action,
        points: points === "" ? null : Number(points),
        feedback,
        notify,
      });
      onChanged();
    } catch (err: any) {
      notifications.show({ color: "red", message: err?.response?.data?.message || t("Error") });
    } finally {
      setSaving(false);
    }
  };

  const reset = () =>
    modals.openConfirmModal({
      title: t("Delete submission?"),
      children: <Text size="sm">{t("The code and the result are deleted. The person can start again.")}</Text>,
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await resetCodeSubmission({ pageId, codeId, scopeKey: row.scopeKey });
        onChanged();
      },
    });

  return (
    <Stack gap="xs" mt="xs">
      <Group justify="space-between">
        <Text fw={600}>{row.label}</Text>
        <Group gap="xs">
          <Button size="xs" leftSection={<IconPlayerPlay size={14} />} onClick={onCheck} disabled={busy || hidden === null || !row.code.trim()}>
            {row.results ? t("Check again") : t("Check")}
          </Button>
          <Button size="xs" variant="subtle" color="red" leftSection={<IconTrash size={14} />} onClick={reset}>
            {t("Delete")}
          </Button>
        </Group>
      </Group>
      <Group align="flex-start" grow wrap="wrap" gap="md">
        {/* Klasse "ProseMirror": Farben der Syntaxhervorhebung wie im Editor */}
        <div className="ProseMirror" style={{ minWidth: 320, padding: 0, minHeight: 0 }}>
          <CodeEditor value={row.code} language={language} readOnly lineNumbers ariaLabel={t("Code")} />
        </div>
        <Stack gap="xs" style={{ minWidth: 300 }}>
          {shown ? (
            <CodeTestResults
              title={row.results ? t("Result of the check") : t("Own run of the visible tests (not checked yet)")}
              tests={task.tests}
              hiddenTests={row.results ? hidden ?? [] : null}
              hiddenCount={task.hidden.count}
              results={shown}
              showDetails
              withPoints
            />
          ) : (
            <Text size="sm" c="dimmed">
              {t("Not checked yet.")}
            </Text>
          )}
          <Group gap="xs" align="flex-end">
            <NumberInput
              label={t("Points")}
              description={row.autoPoints !== null ? t("From the tests: {{n}}", { n: formatCodePoints(row.autoPoints) }) : undefined}
              min={0}
              max={maxPoints || undefined}
              step={0.5}
              decimalScale={1}
              value={points}
              onChange={(v) => setPoints(typeof v === "bigint" ? Number(v) : v)}
              w={160}
              suffix={` / ${formatCodePoints(maxPoints)}`}
            />
          </Group>
          <Textarea
            label={t("Feedback")}
            value={feedback}
            onChange={(e) => setFeedback(e.currentTarget.value)}
            autosize
            minRows={2}
            maxRows={6}
            maxLength={CODE_TASK_MAX_FEEDBACK_LENGTH}
          />
          <Group gap="xs">
            <Button size="xs" color="green" leftSection={<IconCheck size={14} />} onClick={() => act("grade")} loading={saving}>
              {row.status === "graded" ? t("Save") : t("Grade")}
            </Button>
            {row.status !== "returned" && row.status !== "draft" && (
              <Button size="xs" variant="light" color="orange" leftSection={<IconArrowBackUp size={14} />} onClick={() => act("return")} loading={saving}>
                {t("Return for revision")}
              </Button>
            )}
            {row.status === "graded" && (
              <Button size="xs" variant="default" onClick={() => act("reopen")} loading={saving}>
                {t("Undo grading")}
              </Button>
            )}
          </Group>
        </Stack>
      </Group>
    </Stack>
  );
}

