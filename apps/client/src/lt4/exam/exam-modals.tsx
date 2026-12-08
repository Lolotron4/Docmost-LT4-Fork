// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Prüfungsmodus: Einstellungen, Start planen und Übersicht für die Lehrkraft.
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Menu,
  Modal,
  NumberInput,
  Radio,
  ScrollArea,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { atom, PrimitiveAtom, useAtom, useSetAtom } from "jotai";
import {
  IconCheck,
  IconClockPlus,
  IconDots,
  IconDownload,
  IconInfoCircle,
  IconLockOpen,
  IconSchool,
  IconSend,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  deleteExam,
  errorMessage,
  EXAM_OVERVIEW_KEY,
  examPersonAction,
  getExamConfig,
  getExamOverview,
  IExamOverview,
  IExamSettings,
  invalidateExams,
  resetExam,
  saveExam,
  startExam,
  useCountdown,
  useExamPageState,
  formatDuration,
  formatPercent,
  formatPoints,
} from "./exam-service";

export const examModalAtom = atom(null as null | { kind: "settings" | "overview" | "schedule"; pageId: string }) as PrimitiveAtom<
  null | { kind: "settings" | "overview" | "schedule"; pageId: string }
>;

export function ExamModals() {
  const [modal, setModal] = useAtom(examModalAtom);
  const close = () => setModal(null);
  return (
    <>
      {modal?.kind === "settings" && <ExamSettingsModal pageId={modal.pageId} onClose={close} />}
      {modal?.kind === "schedule" && <ExamScheduleModal pageId={modal.pageId} onClose={close} />}
      {modal?.kind === "overview" && <ExamOverviewModal pageId={modal.pageId} onClose={close} />}
    </>
  );
}

export function ExamMenuItem({ pageId, readOnly }: { pageId?: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const setModal = useSetAtom(examModalAtom);
  const { data } = useExamPageState(pageId);
  if (!pageId) return null;
  const exam = data?.exam;
  const allowed = exam ? !!data?.canManage : !readOnly;
  if (!allowed || data?.parentExam) return null;
  return (
    <Menu.Item leftSection={<IconSchool size={16} />} onClick={() => setModal({ kind: "settings", pageId })}>
      {exam ? t("Exam settings") : t("Create exam")}
    </Menu.Item>
  );
}

const TYPE_LABELS: Record<string, string> = {
  cloze: "Cloze text",
  quiz: "Multiple choice",
  matching: "Matching",
  plot: "Function task",
  mathtask: "Math tasks",
  freetext: "Free text",
};

function ExamSettingsModal({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const config = useQuery({
    queryKey: ["lt4-exam-config", pageId],
    queryFn: () => getExamConfig(pageId),
    retry: false,
  });
  const exam = config.data?.exam ?? null;
  const [settings, setSettings] = useState<IExamSettings>({
    durationMin: 45,
    lockScope: "workspace",
    includeWriters: false,
    instructions: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (exam) setSettings(exam.settings);
  }, [exam?.id]);

  const running = exam?.status === "running";
  const tasks = config.data?.tasks;

  async function save(thenStart = false) {
    setSaving(true);
    try {
      await saveExam(pageId, settings);
      if (thenStart) await startExam(pageId, null);
      invalidateExams();
      notifications.show({
        color: "green",
        message: thenStart ? t("The exam has started.") : t("Exam saved"),
      });
      onClose();
    } catch (err) {
      notifications.show({ color: "red", message: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    modals.openConfirmModal({
      title: t("Remove exam mode"),
      children: (
        <Text size="sm">
          {t("The page becomes a normal page again. Answers stay, start times and submissions are deleted.")}
        </Text>
      ),
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        try {
          await deleteExam(pageId);
          invalidateExams();
          onClose();
        } catch (err) {
          notifications.show({ color: "red", message: errorMessage(err) });
        }
      },
    });
  }

  return (
    <Modal opened onClose={onClose} title={exam ? t("Exam settings") : t("Create exam")} size="lg">
      {config.isPending ? (
        <Group justify="center" py="lg">
          <Loader size="sm" />
        </Group>
      ) : config.isError ? (
        <Alert color="red">{errorMessage(config.error)}</Alert>
      ) : (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t(
              "In exam mode, learners only see this page during the exam time. Solutions are removed from the page, other pages can be locked, and when the time is up all answers are submitted automatically.",
            )}
          </Text>
          {tasks && (
            <Alert variant="light" color={tasks.count ? "blue" : "yellow"} icon={<IconInfoCircle size={16} />}>
              {tasks.count
                ? t("{{count}} graded tasks with {{points}} points on this page", {
                    count: tasks.count,
                    points: formatPoints(tasks.maxPoints),
                  }) +
                  (tasks.types.length ? ` (${tasks.types.map((x) => t(TYPE_LABELS[x] ?? x)).join(", ")})` : "")
                : t("This page has no graded tasks yet. Add cloze texts, multiple choice, matching, math or free text tasks that save per person or per group.")}
              {tasks.ungraded > 0 && (
                <Text size="xs" mt={4}>
                  {t("{{count}} tasks are not graded because they save for everyone or not at all.", {
                    count: tasks.ungraded,
                  })}
                </Text>
              )}
            </Alert>
          )}

          <NumberInput
            label={t("Time limit (minutes)")}
            description={running ? t("Changing it moves the end for everyone.") : undefined}
            min={1}
            max={600}
            value={settings.durationMin}
            onChange={(v) => setSettings((s) => ({ ...s, durationMin: Number(v) || 1 }))}
          />

          <Radio.Group
            label={t("Lock other pages during the exam")}
            value={settings.lockScope}
            onChange={(v) => setSettings((s) => ({ ...s, lockScope: v as IExamSettings["lockScope"] }))}
          >
            <Stack gap={6} mt={6}>
              <Radio value="workspace" label={t("All other pages (recommended)")} />
              <Radio value="space" label={t("Only pages in this space")} />
              <Radio value="none" label={t("Do not lock other pages")} />
            </Stack>
          </Radio.Group>

          <Textarea
            label={t("Notes for learners")}
            description={t("Shown before the start and at the top of the exam.")}
            autosize
            minRows={2}
            maxLength={2000}
            value={settings.instructions}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setSettings((s) => ({ ...s, instructions: value }));
            }}
          />

          <Switch
            label={t("Also applies to people with edit rights")}
            description={t(
              "Otherwise everyone who may edit this page counts as a teacher. When switched on, only space admins, workspace owners/admins and the creator of the exam are exempt.",
            )}
            checked={settings.includeWriters}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setSettings((s) => ({ ...s, includeWriters: checked }));
            }}
          />

          <Group justify="space-between" mt="sm">
            {exam ? (
              <Button variant="subtle" color="red" onClick={remove}>
                {t("Remove exam mode")}
              </Button>
            ) : (
              <span />
            )}
            <Group gap="xs">
              <Button variant="default" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button variant={!exam || exam.status === "draft" ? "default" : "filled"} loading={saving} onClick={() => save(false)}>
                {t("Save")}
              </Button>
              {(!exam || exam.status === "draft") && (
                <Button loading={saving} onClick={() => save(true)}>
                  {t("Save and start now")}
                </Button>
              )}
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ExamScheduleModal({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(() => {
    const d = new Date(Date.now() + 15 * 60_000);
    d.setSeconds(0, 0);
    return toLocalInput(d);
  });
  const [saving, setSaving] = useState(false);
  async function schedule() {
    const d = new Date(value);
    if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
      notifications.show({ color: "red", message: t("Please choose a time in the future.") });
      return;
    }
    setSaving(true);
    try {
      await startExam(pageId, d.toISOString());
      invalidateExams();
      onClose();
    } catch (err) {
      notifications.show({ color: "red", message: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal opened onClose={onClose} title={t("Schedule start")}>
      <Stack>
        <TextInput
          type="datetime-local"
          label={t("Start")}
          description={t("The exam opens automatically at this time.")}
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button loading={saving} onClick={schedule}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

type Person = IExamOverview["people"][number];

function statusBadge(p: Person, t: (k: string, o?: any) => string) {
  if (p.phase === "active") {
    return p.startedAt ? (
      <Badge color="blue" variant="light">
        {t("Working")}
      </Badge>
    ) : (
      <Badge color="gray" variant="light">
        {t("Not opened yet")}
      </Badge>
    );
  }
  if (p.phase === "waiting") return <Badge color="gray" variant="light">{t("Waiting")}</Badge>;
  if (!p.startedAt && !p.submittedAt) return <Badge color="gray" variant="outline">{t("Did not take part")}</Badge>;
  const label =
    p.submitKind === "manual"
      ? t("Submitted")
      : p.submitKind === "teacher"
        ? t("Ended by teacher")
        : t("Time is up");
  return (
    <Badge color="green" variant="light" leftSection={<IconCheck size={12} />}>
      {label}
    </Badge>
  );
}

function fmtTime(value: string | null | undefined) {
  if (!value) return "–";
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function toCsv(data: IExamOverview, t: (k: string) => string) {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = [t("Name"), t("Status"), t("Started"), t("Submitted"), t("Points"), t("Max. points"), t("Percent"), t("Grade (mark)")];
  const rows = data.people.map((p) => [
    p.name,
    p.phase === "active" ? t("Working") : p.submittedAt ? t("Submitted") : t("Did not take part"),
    p.startedAt ? new Date(p.startedAt).toLocaleString() : "",
    p.submittedAt ? new Date(p.submittedAt).toLocaleString() : "",
    formatPoints(p.stats.points),
    formatPoints(p.stats.maxPoints),
    p.stats.percent === null ? "" : Math.round(p.stats.percent),
    p.grade ?? "",
  ]);
  return [head, ...rows].map((r) => r.map(esc).join(";")).join("\n");
}

function ExamOverviewModal({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: [EXAM_OVERVIEW_KEY, pageId],
    queryFn: () => getExamOverview(pageId),
    refetchInterval: 10_000,
    retry: false,
  });
  const data = query.data;
  const exam = data?.exam;
  const left = useCountdown(exam?.status === "running" ? exam.endsAt : null, data?.serverNow);

  const counts = useMemo(() => {
    const people = data?.people ?? [];
    return {
      total: people.length,
      working: people.filter((p) => p.phase === "active" && p.startedAt).length,
      submitted: people.filter((p) => p.submittedAt).length,
    };
  }, [data]);

  async function act(person: Person, action: "extra" | "reopen" | "submit", minutes?: number) {
    try {
      await examPersonAction({ pageId, userId: person.id, action, minutes });
      invalidateExams();
      query.refetch();
    } catch (err) {
      notifications.show({ color: "red", message: errorMessage(err) });
    }
  }

  function askMinutes(person: Person, action: "extra" | "reopen") {
    let minutes = action === "extra" ? person.extraMinutes || 10 : 10;
    modals.openConfirmModal({
      title: action === "extra" ? t("Extra time for {{name}}", { name: person.name }) : t("Reopen for {{name}}", { name: person.name }),
      children: (
        <NumberInput
          label={action === "extra" ? t("Extra minutes (in total)") : t("Minutes from now")}
          defaultValue={minutes}
          min={action === "extra" ? 0 : 1}
          max={600}
          onChange={(v) => (minutes = Number(v) || 0)}
          data-autofocus
        />
      ),
      labels: { confirm: t("Save"), cancel: t("Cancel") },
      onConfirm: () => act(person, action, minutes),
    });
  }

  function exportCsv() {
    if (!data) return;
    const blob = new Blob(["﻿" + toCsv(data, t)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pruefung-ergebnisse.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const showPoints = exam && (exam.status === "ended" || exam.status === "released" || exam.status === "running");

  return (
    <Modal opened onClose={onClose} title={t("Exam overview")} size="xl">
      {query.isPending ? (
        <Group justify="center" py="lg">
          <Loader size="sm" />
        </Group>
      ) : query.isError || !data ? (
        <Alert color="red">{errorMessage(query.error)}</Alert>
      ) : (
        <Stack gap="sm">
          <Group justify="space-between">
            <Group gap="xs">
              <Badge variant="light">{t("{{n}} participants", { n: counts.total })}</Badge>
              <Badge variant="light" color="blue">
                {t("{{n}} working", { n: counts.working })}
              </Badge>
              <Badge variant="light" color="green">
                {t("{{n}} submitted", { n: counts.submitted })}
              </Badge>
              {left !== null && (
                <Badge variant="light" color="orange">
                  {t("{{time}} left", { time: formatDuration(left) })}
                </Badge>
              )}
            </Group>
            <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} onClick={exportCsv}>
              {t("Export CSV")}
            </Button>
          </Group>
          {exam?.status === "running" && (
            <Text size="xs" c="dimmed">
              {t("Points are visible to you only. Free text answers count once you have graded them.")}
            </Text>
          )}
          <ScrollArea.Autosize mah="60vh">
            <Table striped highlightOnHover verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("Name")}</Table.Th>
                  <Table.Th>{t("Status")}</Table.Th>
                  <Table.Th>{t("Started")}</Table.Th>
                  <Table.Th>{t("Submitted")}</Table.Th>
                  {showPoints && <Table.Th>{t("Points")}</Table.Th>}
                  {showPoints && <Table.Th>{t("Grade (mark)")}</Table.Th>}
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.people.map((p) => (
                  <Table.Tr key={p.id}>
                    <Table.Td>
                      <Group gap={8} wrap="nowrap">
                        <Avatar src={p.avatarUrl} size={24} radius="xl" name={p.name} color="initials" />
                        <Text size="sm">{p.name}</Text>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        {statusBadge(p, t)}
                        {p.extraMinutes > 0 && (
                          <Tooltip label={t("{{n}} min extra time", { n: p.extraMinutes })}>
                            <Badge variant="outline" color="orange" size="sm">
                              +{p.extraMinutes}
                            </Badge>
                          </Tooltip>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>{fmtTime(p.startedAt)}</Table.Td>
                    <Table.Td>{fmtTime(p.submittedAt)}</Table.Td>
                    {showPoints && (
                      <Table.Td>
                        {p.stats.maxPoints > 0 ? (
                          <Text size="sm">
                            {formatPoints(p.stats.points)} / {formatPoints(p.stats.maxPoints)}{" "}
                            <Text span c="dimmed" size="xs">
                              ({formatPercent(p.stats.percent)})
                            </Text>
                            {p.stats.pending > 0 && (
                              <Tooltip label={t("{{n}} free text answers are waiting for grading", { n: p.stats.pending })}>
                                <Badge ml={4} size="xs" color="yellow" variant="light">
                                  {t("open")}
                                </Badge>
                              </Tooltip>
                            )}
                          </Text>
                        ) : (
                          "–"
                        )}
                      </Table.Td>
                    )}
                    {showPoints && (
                      <Table.Td>
                        <Text fw={600}>{p.stats.answered ? p.grade ?? "–" : "–"}</Text>
                      </Table.Td>
                    )}
                    <Table.Td>
                      {exam?.status !== "released" && exam?.status !== "draft" && (
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon variant="subtle" color="gray" aria-label={t("Actions")}>
                              <IconDots size={16} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item leftSection={<IconClockPlus size={14} />} onClick={() => askMinutes(p, "extra")}>
                              {t("Extra time…")}
                            </Menu.Item>
                            {p.phase === "done" && !exam?.endedAt && (
                              <Menu.Item leftSection={<IconLockOpen size={14} />} onClick={() => askMinutes(p, "reopen")}>
                                {t("Reopen…")}
                              </Menu.Item>
                            )}
                            {p.phase === "active" && (
                              <Menu.Item leftSection={<IconSend size={14} />} onClick={() => act(p, "submit")}>
                                {t("Submit now")}
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
                {!data.people.length && (
                  <Table.Tr>
                    <Table.Td colSpan={7}>
                      <Text size="sm" c="dimmed" ta="center" py="md">
                        {t("Nobody takes part yet. Participants are all members of the space who can view this page and are not teachers.")}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
        </Stack>
      )}
    </Modal>
  );
}

/** Bestätigung "Zurücksetzen" (für die Leiste). */
export function confirmResetExam(pageId: string, t: (k: string) => string) {
  let deleteAnswers = false;
  modals.openConfirmModal({
    title: t("Reset exam"),
    children: (
      <Stack gap="sm">
        <Text size="sm">
          {t("Start times and submissions are deleted. The exam can then be started again.")}
        </Text>
        <Checkbox
          label={t("Also delete all answers on this page")}
          onChange={(e) => (deleteAnswers = e.currentTarget.checked)}
        />
      </Stack>
    ),
    labels: { confirm: t("Reset"), cancel: t("Cancel") },
    confirmProps: { color: "red" },
    onConfirm: async () => {
      try {
        await resetExam(pageId, deleteAnswers);
        invalidateExams();
      } catch (err) {
        notifications.show({ color: "red", message: errorMessage(err) });
      }
    },
  });
}
