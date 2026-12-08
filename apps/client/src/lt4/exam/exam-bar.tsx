// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Prüfungsmodus: Leiste oben auf der Prüfungsseite (Lehrkraft: Steuerung,
// Lernende nach der Freigabe: Ergebnis).
import { useState } from "react";
import { Badge, Button, Group, Menu, Paper, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useSetAtom } from "jotai";
import {
  IconCalendarTime,
  IconChartBar,
  IconChevronDown,
  IconClockPlus,
  IconEye,
  IconEyeOff,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconSchool,
  IconSettings,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  endExam,
  errorMessage,
  extendExam,
  formatDuration,
  formatPercent,
  formatPoints,
  IExamPageState,
  invalidateExams,
  releaseExam,
  startExam,
  unscheduleExam,
  useCountdown,
  useExamPageState,
} from "./exam-service";
import { confirmResetExam, examModalAtom } from "./exam-modals";

export function ExamBar({ pageId }: { pageId?: string }) {
  const { data } = useExamPageState(pageId, 15_000);
  if (!pageId || !data?.exam) return null;
  if (data.role === "teacher") return <TeacherBar pageId={pageId} state={data} />;
  if (data.role === "participant" && data.exam.status === "released") return <ResultBar state={data} />;
  return null;
}

function StatusBadge({ state }: { state: IExamPageState }) {
  const { t } = useTranslation();
  const exam = state.exam!;
  const left = useCountdown(exam.status === "running" ? exam.endsAt : null, state.serverNow);
  switch (exam.status) {
    case "draft":
      return <Badge variant="light" color="gray">{t("Not started")}</Badge>;
    case "scheduled":
      return (
        <Badge variant="light" color="violet">
          {t("Starts {{time}}", { time: new Date(exam.startsAt!).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) })}
        </Badge>
      );
    case "running":
      return (
        <Badge variant="filled" color="red">
          {t("Running")} · {formatDuration(left)}
        </Badge>
      );
    case "ended":
      return <Badge variant="light" color="orange">{t("Ended – results not released")}</Badge>;
    case "released":
      return <Badge variant="light" color="green">{t("Results released")}</Badge>;
  }
}

function TeacherBar({ pageId, state }: { pageId: string; state: IExamPageState }) {
  const { t } = useTranslation();
  const setModal = useSetAtom(examModalAtom);
  const exam = state.exam!;
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, message?: string) {
    setBusy(true);
    try {
      await fn();
      invalidateExams();
      if (message) notifications.show({ color: "green", message });
    } catch (err) {
      notifications.show({ color: "red", message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  function confirmEnd() {
    modals.openConfirmModal({
      title: t("End exam now"),
      children: <Text size="sm">{t("The exam ends for everyone now. All answers are submitted.")}</Text>,
      labels: { confirm: t("End exam"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => run(() => endExam(pageId), t("The exam has ended.")),
    });
  }

  function confirmRelease() {
    modals.openConfirmModal({
      title: t("Release results"),
      children: (
        <Text size="sm">
          {t("Learners then see the normal page again with their answers, points and grade. Solutions are visible as configured in each task.")}
        </Text>
      ),
      labels: { confirm: t("Release"), cancel: t("Cancel") },
      onConfirm: () => run(() => releaseExam(pageId, true), t("Results released")),
    });
  }

  return (
    <Paper withBorder radius="md" p="xs" px="sm" mb="md" className="lt4-exam-bar">
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <IconSchool size={18} />
          <Text fw={600} size="sm">
            {t("Exam mode")}
          </Text>
          <StatusBadge state={state} />
          <Text size="xs" c="dimmed">
            {t("{{n}} min", { n: exam.settings.durationMin })}
            {exam.settings.lockScope !== "none" &&
              ` · ${exam.settings.lockScope === "workspace" ? t("other pages locked") : t("space locked")}`}
          </Text>
        </Group>
        <Group gap={6}>
          {(exam.status === "draft" || exam.status === "scheduled") && (
            <>
              <Button
                size="xs"
                color="red"
                leftSection={<IconPlayerPlay size={14} />}
                loading={busy}
                onClick={() => run(() => startExam(pageId, null), t("The exam has started."))}
              >
                {t("Start now")}
              </Button>
              {exam.status === "draft" ? (
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconCalendarTime size={14} />}
                  onClick={() => setModal({ kind: "schedule", pageId })}
                >
                  {t("Schedule start")}
                </Button>
              ) : (
                <Button size="xs" variant="default" loading={busy} onClick={() => run(() => unscheduleExam(pageId))}>
                  {t("Cancel schedule")}
                </Button>
              )}
            </>
          )}
          {exam.status === "running" && (
            <>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <Button size="xs" variant="default" leftSection={<IconClockPlus size={14} />} rightSection={<IconChevronDown size={12} />}>
                    {t("Exam time")}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  {[5, 10, 15].map((m) => (
                    <Menu.Item key={m} onClick={() => run(() => extendExam(pageId, m))}>
                      {t("+{{n}} min for everyone", { n: m })}
                    </Menu.Item>
                  ))}
                  <Menu.Item onClick={() => run(() => extendExam(pageId, -5))}>{t("−5 min for everyone")}</Menu.Item>
                </Menu.Dropdown>
              </Menu>
              <Button size="xs" color="red" variant="light" leftSection={<IconPlayerStop size={14} />} onClick={confirmEnd}>
                {t("End now")}
              </Button>
            </>
          )}
          {(exam.status === "ended" || exam.status === "running") && (
            <Button size="xs" color="green" leftSection={<IconEye size={14} />} loading={busy} onClick={confirmRelease}>
              {t("Release results")}
            </Button>
          )}
          {exam.status === "released" && (
            <Button
              size="xs"
              variant="default"
              leftSection={<IconEyeOff size={14} />}
              loading={busy}
              onClick={() => run(() => releaseExam(pageId, false))}
            >
              {t("Hide results again")}
            </Button>
          )}
          {exam.status !== "draft" && (
            <Button size="xs" variant="light" leftSection={<IconChartBar size={14} />} onClick={() => setModal({ kind: "overview", pageId })}>
              {t("Overview")}
            </Button>
          )}
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button size="xs" variant="default" px={8} aria-label={t("More")}>
                <IconSettings size={14} />
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconSettings size={14} />} onClick={() => setModal({ kind: "settings", pageId })}>
                {t("Settings")}
              </Menu.Item>
              {exam.status !== "draft" && (
                <Menu.Item color="red" leftSection={<IconRefresh size={14} />} onClick={() => confirmResetExam(pageId, t)}>
                  {t("Reset exam…")}
                </Menu.Item>
              )}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>
      {exam.status === "draft" && (
        <Text size="xs" c="dimmed" mt={6}>
          {t("Learners cannot open this page until the exam starts. Prepare the tasks, then press “Start now” or schedule a start.")}
        </Text>
      )}
    </Paper>
  );
}

function ResultBar({ state }: { state: IExamPageState }) {
  const { t } = useTranslation();
  const r = state.result;
  return (
    <Paper withBorder radius="md" p="sm" mb="md" className="lt4-exam-result">
      <Group gap="sm">
        <IconSchool size={18} />
        <Text fw={600} size="sm">
          {t("Exam result")}
        </Text>
        {r && r.maxPoints > 0 ? (
          <>
            <Text size="sm">
              {formatPoints(r.points)} / {formatPoints(r.maxPoints)} {t("points")} ({formatPercent(r.percent)})
            </Text>
            {r.grade && (
              <Badge size="lg" variant="light">
                {t("Grade (mark)")} {r.grade}
              </Badge>
            )}
            {r.pending > 0 && (
              <Text size="xs" c="dimmed">
                {t("{{n}} free text answers are waiting for grading", { n: r.pending })}
              </Text>
            )}
          </>
        ) : (
          <Text size="sm" c="dimmed">
            {t("No graded tasks.")}
          </Text>
        )}
      </Group>
    </Paper>
  );
}
