// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Prüfungsmodus: Ansicht für Teilnehmende.
//  - ExamPageView: die Prüfung selbst (bereinigter Inhalt, Restzeit, Abgeben)
//  - ExamLocked: Warteseite bzw. Hinweis "du bist gerade in einer Prüfung"
//  - ExamWatcher: leitet bei Prüfungsbeginn automatisch zur Prüfung
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { IconAlarm, IconCheck, IconClock, IconLock, IconSchool, IconSend } from "@tabler/icons-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReadonlyPageEditor from "@/features/editor/readonly-page-editor";
import { buildPageUrl } from "@/features/page/page.utils";
import { getPageById } from "@/features/page/services/page-service";
import {
  EXAM_ACTIVE_KEY,
  EXAM_STATE_KEY,
  errorMessage,
  formatDuration,
  getMyActiveExams,
  IExamLockInfo,
  invalidateExams,
  submitExam,
  useCountdown,
  useExamPageState,
} from "./exam-service";
import { queryClient } from "@/main.tsx";
import classes from "./exam.module.css";
import { clozeMineKey } from "../cloze/cloze-service";
import { freetextMineKey } from "../freetext/freetext-service";

// Nicht bei jedem Sekundentakt der Restzeit neu zeichnen
const MemoReadonlyEditor = React.memo(ReadonlyPageEditor);

interface ExamPage {
  id: string;
  title: string;
  content: any;
  slugId: string;
}

export function ExamPageView({ page, onChanged }: { page: ExamPage; onChanged: () => void }) {
  const { t } = useTranslation();
  const { data, refetch } = useExamPageState(page.id, 20_000);
  const me = data?.me;
  const active = me?.phase === "active";
  const left = useCountdown(active ? me?.endsAt : null, data?.serverNow);
  const [timeUp, setTimeUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const wasActive = useRef(false);

  // Zeit abgelaufen: kurz warten (letzte Antworten speichern), dann neu laden
  useEffect(() => {
    if (active) wasActive.current = true;
    if (active && left === 0 && !timeUp) {
      setTimeUp(true);
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.setTimeout(() => {
        refetch();
        onChanged();
      }, 2500);
    }
  }, [active, left]);

  // Freigabe der Ergebnisse oder Zurücksetzen: normale Seite laden
  useEffect(() => {
    if (!data) return;
    if (data.exam?.status === "released" || !data.exam || data.role === "teacher" || me?.phase === "waiting") {
      onChanged();
    }
  }, [data?.exam?.status, data?.role, me?.phase]);

  function confirmSubmit() {
    modals.openConfirmModal({
      title: t("Submit exam"),
      children: (
        <Text size="sm">
          {t("After submitting you can no longer change your answers. Submit now?")}
        </Text>
      ),
      labels: { confirm: t("Hand in"), cancel: t("Keep working") },
      onConfirm: async () => {
        setSubmitting(true);
        (document.activeElement as HTMLElement | null)?.blur?.();
        // laufende Speichervorgänge abwarten
        await new Promise((r) => window.setTimeout(r, 1200));
        try {
          await submitExam(page.id);
          invalidateExams();
          onChanged();
        } catch (err) {
          notifications.show({ color: "red", message: errorMessage(err) });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  const warn = left !== null && left <= 5 * 60_000;
  const done = !!me && me.phase === "done";
  // Beim Öffnen und nach der Abgabe die gespeicherten Antworten frisch laden,
  // bevor die Aufgabenblöcke (neu) erscheinen
  useMemo(() => {
    queryClient.removeQueries({ queryKey: clozeMineKey(page.id) });
    queryClient.removeQueries({ queryKey: freetextMineKey(page.id) });
  }, [page.id, done]);

  return (
    <div className={classes.examRoot}>
      <div className={classes.examHeader}>
        <Paper withBorder radius="md" p="xs" px="sm" className={warn ? classes.warn : undefined}>
          <Group justify="space-between" gap="xs">
            <Group gap="xs">
              <IconSchool size={18} />
              <Text fw={600} size="sm">
                {t("Exam")}
              </Text>
              {active && (
                <Badge
                  size="lg"
                  variant={warn ? "filled" : "light"}
                  color={warn ? "red" : "blue"}
                  leftSection={<IconClock size={14} />}
                  className={classes.timer}
                >
                  {formatDuration(left)}
                </Badge>
              )}
              {done && (
                <Badge size="lg" color="green" variant="light" leftSection={<IconCheck size={14} />}>
                  {t("Submitted")}
                </Badge>
              )}
            </Group>
            {active && (
              <Button size="xs" leftSection={<IconSend size={14} />} loading={submitting} onClick={confirmSubmit}>
                {t("Hand in")}
              </Button>
            )}
          </Group>
        </Paper>
      </div>

      {data?.exam?.settings.instructions && active && (
        <Alert variant="light" color="blue" mb="md" className={classes.notes}>
          <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
            {data.exam.settings.instructions}
          </Text>
        </Alert>
      )}
      {done && (
        <Alert variant="light" color="green" mb="md" icon={<IconCheck size={16} />}>
          {me?.submitKind === "manual"
            ? t("You have submitted the exam. Your answers can no longer be changed.")
            : me?.submitKind === "teacher"
              ? t("The teacher has ended the exam. Your answers were submitted automatically.")
              : t("The time is up. Your answers were submitted automatically.")}{" "}
          {t("You will see your result here once it is released.")}
        </Alert>
      )}

      <div className={done ? classes.frozen : undefined} inert={done || undefined}>
        <MemoReadonlyEditor key={`${page.id}-${done ? "done" : "open"}`} title={page.title} content={page.content} pageId={page.id} />
      </div>

      <Modal opened={timeUp && !done} onClose={() => {}} withCloseButton={false} centered>
        <Stack align="center" ta="center" py="md">
          <ThemeIcon size={56} radius="xl" color="orange" variant="light">
            <IconAlarm size={30} />
          </ThemeIcon>
          <Title order={3}>{t("Time is up")}</Title>
          <Text size="sm">{t("Your answers are being submitted…")}</Text>
          <Loader size="sm" />
        </Stack>
      </Modal>
    </div>
  );
}

/** Statt der Seite: Prüfung beginnt noch nicht / du bist gerade in einer Prüfung. */
export function ExamLocked({ pageId, info, onUnlocked }: { pageId: string; info: IExamLockInfo; onUnlocked: () => void }) {
  const { t } = useTranslation();
  if (info.kind === "elsewhere") return <ExamElsewhere info={info} />;
  if (info.kind === "exam") {
    return (
      <Center px="md" py={60}>
        <Alert color="orange" icon={<IconLock size={16} />} maw={520}>
          {t("This content is not available during the exam.")}
        </Alert>
      </Center>
    );
  }
  return <ExamWaiting pageId={pageId} info={info} onUnlocked={onUnlocked} />;
}

function ExamWaiting({ pageId, info, onUnlocked }: { pageId: string; info: IExamLockInfo; onUnlocked: () => void }) {
  const { t } = useTranslation();
  const isSub = !!info.subpage;
  const { data } = useExamPageState(isSub ? undefined : pageId, 5_000);
  const startsIn = useCountdown(data?.exam?.status === "scheduled" ? data.exam.startsAt : null, data?.serverNow);
  const notified = useRef(false);

  useEffect(() => {
    if (!data || notified.current) return;
    const phase = data.me?.phase;
    if (!data.exam || data.role === "teacher" || (phase && phase !== "waiting")) {
      notified.current = true;
      onUnlocked();
    }
  }, [data]);

  useEffect(() => {
    if (startsIn === 0 && !notified.current) {
      window.setTimeout(() => queryClient.invalidateQueries({ queryKey: [EXAM_STATE_KEY, pageId] }), 800);
    }
  }, [startsIn]);

  return (
    <Center px="md" py={60}>
      <Paper withBorder radius="lg" p="xl" maw={560} w="100%" className="lt4-exam-waiting">
        <Stack gap="md" align="center" ta="center">
          <ThemeIcon size={64} radius="xl" variant="light" color="gray">
            {isSub ? <IconLock size={34} /> : <IconSchool size={34} />}
          </ThemeIcon>
          <Title order={3}>{isSub ? t("This page belongs to an exam") : t("The exam has not started yet")}</Title>
          {isSub ? (
            <Text size="sm" c="dimmed">
              {t("It stays locked until the results are released.")}
            </Text>
          ) : (
            <>
              {data?.exam?.status === "scheduled" && data.exam.startsAt && (
                <Text size="sm">
                  {t("Start: {{time}}", {
                    time: new Date(data.exam.startsAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
                  })}
                  {startsIn !== null && ` · ${t("in {{time}}", { time: formatDuration(startsIn) })}`}
                </Text>
              )}
              {data?.exam && (
                <Text size="sm" c="dimmed">
                  {t("Time limit: {{n}} minutes", { n: data.exam.settings.durationMin })}
                </Text>
              )}
              {data?.exam?.settings.instructions && (
                <Alert variant="light" color="blue" w="100%" ta="left">
                  <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                    {data.exam.settings.instructions}
                  </Text>
                </Alert>
              )}
              <Text size="xs" c="dimmed">
                {t("This page opens automatically when the exam starts.")}
              </Text>
            </>
          )}
        </Stack>
      </Paper>
    </Center>
  );
}

function useExamPageLink(examPageId?: string) {
  return useQuery({
    queryKey: ["lt4-exam-page-link", examPageId],
    queryFn: async () => {
      const p: any = await getPageById({ pageId: examPageId! });
      return buildPageUrl(p?.space?.slug, p.slugId, p.title ?? undefined);
    },
    enabled: !!examPageId,
    retry: false,
    staleTime: 60_000,
  });
}

function ExamElsewhere({ info }: { info: IExamLockInfo }) {
  const { t } = useTranslation();
  const link = useExamPageLink(info.examPageId);
  return (
    <Center px="md" py={60}>
      <Paper withBorder radius="lg" p="xl" maw={560} w="100%">
        <Stack gap="md" align="center" ta="center">
          <ThemeIcon size={64} radius="xl" variant="light" color="red">
            <IconLock size={34} />
          </ThemeIcon>
          <Title order={3}>{t("You are taking an exam")}</Title>
          <Text size="sm" c="dimmed">
            {t("Other pages are locked until you submit or the time is up.")}
          </Text>
          {link.data && (
            <Button component={Link} to={link.data} leftSection={<IconSchool size={16} />}>
              {t("Back to the exam")}
            </Button>
          )}
        </Stack>
      </Paper>
    </Center>
  );
}

/**
 * Läuft für die angemeldete Person gerade eine Prüfung mit gesperrten
 * Seiten, wird sie automatisch dorthin geleitet (z. B. wenn die Lehrkraft
 * startet, während alle noch auf einer anderen Seite sind).
 */
export function ExamWatcher() {
  const navigate = useNavigate();
  const location = useLocation();
  const { ready } = useTranslation();
  const { data } = useQuery({
    queryKey: [EXAM_ACTIVE_KEY],
    queryFn: getMyActiveExams,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
    staleTime: 5_000,
  });
  const exam = data?.exams.find((e) => e.lockScope !== "none");
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!exam || !ready) return;
    if (location.pathname.includes(exam.slugId)) return;
    const url = buildPageUrl(exam.spaceSlug, exam.slugId, exam.title ?? undefined);
    if (handled.current !== `${exam.examId}:${location.pathname}`) {
      handled.current = `${exam.examId}:${location.pathname}`;
      // Texte erst beim Anzeigen übersetzen (die Sprache kann gerade noch laden)
      notifications.show({ color: "red", title: <Tr k="Exam" />, message: <Tr k="Your exam has started." /> });
      navigate(url);
    }
  }, [exam?.examId, location.pathname, ready]);

  return null;
}

function Tr({ k }: { k: string }) {
  const { t } = useTranslation();
  return <>{t(k)}</>;
}
