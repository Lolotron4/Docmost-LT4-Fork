// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: Leiste oben auf der Startseite und auf jedem Schritt.
import { useEffect, useState } from "react";
import { Anchor, Badge, Button, Group, Paper, Progress, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconArrowRight, IconChartBar, IconCheck, IconRoute, IconSettings } from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { buildPageUrl } from "@/features/page/page.utils";
import {
  errorMessage,
  ILearningPathPageState,
  ILearningPathStep,
  invalidateLearningPaths,
  PAGE_STATE_KEY,
  setLearningPathDone,
  useLearningPathPageState,
} from "./learning-path-service";
import { learningPathModalAtom, StatsText, StepDots, StepStatusIcon, stepTitle, useRuleText } from "./learning-path-ui";
import { queryClient } from "@/main.tsx";

export function LearningPathBar({ pageId }: { pageId?: string }) {
  const [poll, setPoll] = useState(false);
  const { data } = useLearningPathPageState(pageId, poll);
  const path = data?.path;
  // Solange der nächste Schritt noch gesperrt ist, regelmäßig nachsehen
  // (z. B. nach dem Prüfen eines Lückentexts).
  const steps = path?.steps ?? [];
  const idx = steps.findIndex((s) => s.pageId === data?.currentStepPageId);
  const wantPoll = !!path && data?.role === "step" && idx >= 0 && idx + 1 < steps.length && !steps[idx + 1].unlocked;
  useEffect(() => setPoll(wantPoll), [wantPoll]);
  // Nach dem Prüfen/Speichern von Antworten sofort neu auswerten
  useEffect(() => {
    if (!path) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onSaved = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => invalidateLearningPaths(), 400);
    };
    window.addEventListener("lt4:answers-saved", onSaved);
    return () => {
      window.removeEventListener("lt4:answers-saved", onSaved);
      if (timer) clearTimeout(timer);
    };
  }, [path]);

  if (!pageId || !data || !path) return null;
  if (data.role === "start") return <StartBar state={data} />;
  if (data.role === "step") return <StepBar state={data} />;
  return <SubBar state={data} />;
}

function ManageButtons({ state }: { state: ILearningPathPageState }) {
  const { t } = useTranslation();
  const setModal = useSetAtom(learningPathModalAtom);
  if (!state.canManage || !state.path) return null;
  const path = state.path;
  return (
    <Group gap="xs">
      <Button
        size="xs"
        variant="light"
        leftSection={<IconChartBar size={14} />}
        onClick={() => setModal({ kind: "progress", pathId: path.id })}
      >
        {t("Progress")}
      </Button>
      <Button
        size="xs"
        variant="default"
        leftSection={<IconSettings size={14} />}
        onClick={() => setModal({ kind: "settings", pageId: path.parent.id })}
      >
        {t("Settings")}
      </Button>
    </Group>
  );
}

function Header({ state, right }: { state: ILearningPathPageState; right?: React.ReactNode }) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const path = state.path!;
  return (
    <Group justify="space-between" wrap="wrap" gap="xs">
      <Group gap={8} wrap="nowrap">
        <IconRoute size={18} />
        <Text size="sm" fw={600}>
          {t("Learning path")}
          {state.role !== "start" && path.parent.slugId && (
            <>
              {": "}
              <Anchor component={Link} to={buildPageUrl(spaceSlug, path.parent.slugId, path.parent.title ?? undefined)} size="sm" fw={600}>
                {path.parent.icon ? `${path.parent.icon} ` : ""}
                {stepTitle(path.parent, t)}
              </Anchor>
            </>
          )}
        </Text>
        {!path.enabled && (
          <Badge size="xs" color="gray" variant="light">
            {t("Inactive")}
          </Badge>
        )}
        {state.exempt && (
          <Badge size="xs" color="violet" variant="light">
            {t("Teacher view")}
          </Badge>
        )}
      </Group>
      {right}
    </Group>
  );
}

function StartBar({ state }: { state: ILearningPathPageState }) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const { short } = useRuleText();
  const path = state.path!;
  const passed = path.steps.filter((s) => s.passed).length;
  return (
    <Paper withBorder radius="md" p="sm" mx="md" mb="sm" className="lt4-learning-path-bar">
      <Stack gap="xs">
        <Header state={state} right={<ManageButtons state={state} />} />
        {path.steps.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t("This learning path has no steps yet. Create sub-pages of this page – each sub-page is one step.")}
          </Text>
        ) : (
          <>
            {!state.exempt && (
              <Group gap="sm" wrap="nowrap">
                <Progress value={(passed / path.steps.length) * 100} style={{ flex: 1 }} color="green" />
                <Text size="xs" c="dimmed">
                  {t("{{passed}} of {{total}} steps completed", { passed, total: path.steps.length })}
                </Text>
              </Group>
            )}
            <Stack gap={6}>
              {path.steps.map((s, i) => {
                const open = s.unlocked || state.exempt;
                return (
                  <Group key={s.pageId} gap="sm" wrap="nowrap" align="flex-start">
                    <StepStatusIcon step={s} />
                    <div style={{ minWidth: 0 }}>
                      <Text size="sm" fw={500}>
                        {i + 1}.{" "}
                        {open ? (
                          <Anchor component={Link} to={buildPageUrl(spaceSlug, s.slugId, s.title ?? undefined)} size="sm" fw={500}>
                            {s.icon ? `${s.icon} ` : ""}
                            {stepTitle(s, t)}
                          </Anchor>
                        ) : (
                          <Text span c="dimmed" size="sm" fw={500}>
                            {s.icon ? `${s.icon} ` : ""}
                            {stepTitle(s, t)}
                          </Text>
                        )}
                      </Text>
                      {i > 0 && (state.exempt || !s.unlocked) && (
                        <Text size="xs" c="dimmed">
                          {t("Unlocks when")}: {short(s.rule)}
                        </Text>
                      )}
                      {!state.exempt && s.unlocked && <StatsText stats={s.stats} />}
                    </div>
                  </Group>
                );
              })}
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
}

function DoneButton({ step, label }: { step: ILearningPathStep; label?: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      const next = await setLearningPathDone(step.pageId, !step.done);
      queryClient.setQueryData([PAGE_STATE_KEY, step.pageId], next);
      invalidateLearningPaths();
    } catch (err) {
      notifications.show({ color: "red", message: t(errorMessage(err)) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      size="xs"
      variant={step.done ? "light" : "filled"}
      color={step.done ? "green" : "blue"}
      leftSection={<IconCheck size={14} />}
      loading={busy}
      onClick={toggle}
    >
      {step.done ? t("Done – undo") : (label ?? t("Mark as done"))}
    </Button>
  );
}

function StepBar({ state }: { state: ILearningPathPageState }) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const { explain } = useRuleText();
  const path = state.path!;
  const idx = path.steps.findIndex((s) => s.pageId === state.currentStepPageId);
  if (idx < 0) return null;
  const step = path.steps[idx];
  const next = path.steps[idx + 1];

  // Braucht der nächste Schritt "Erledigt" von hier?
  const nextNeedsDone = !!next && (next.rule.type === "done" || (next.fallbackToDone && next.rule.type !== "open"));
  const lastNeedsDone = !next && (!step.stats?.blocks || step.stats.answered < step.stats.blocks);

  let status: React.ReactNode = null;
  if (next) {
    if (next.unlocked) {
      status = (
        <Group gap="xs" wrap="wrap">
          <Text size="sm" c="green.8" fw={500}>
            {t("Step {{n}} is unlocked.", { n: idx + 2 })}
          </Text>
          <Button
            size="xs"
            component={Link}
            to={buildPageUrl(spaceSlug, next.slugId, next.title ?? undefined)}
            rightSection={<IconArrowRight size={14} />}
          >
            {t("Next: {{title}}", { title: stepTitle(next, t) })}
          </Button>
        </Group>
      );
    } else if (!state.exempt) {
      status = (
        <Text size="sm">
          <b>{t("To unlock step {{n}}", { n: idx + 2 })}:</b> {explain(next.rule, stepTitle(step, t), next.fallbackToDone)}
        </Text>
      );
    } else {
      status = (
        <Text size="sm" c="dimmed">
          {t("Learners unlock step {{n}} when", { n: idx + 2 })}: {explain(next.rule, stepTitle(step, t), next.fallbackToDone)}
        </Text>
      );
    }
  } else {
    status = (
      <Text size="sm" c={step.passed && !state.exempt ? "green.8" : undefined} fw={step.passed ? 500 : undefined}>
        {step.passed && !state.exempt ? t("You have completed the learning path!") : t("This is the last step.")}
      </Text>
    );
  }

  return (
    <Paper withBorder radius="md" p="sm" mx="md" mb="sm" className="lt4-learning-path-bar">
      <Stack gap={8}>
        <Header
          state={state}
          right={
            <Group gap="sm">
              <Text size="xs" c="dimmed">
                {t("Step {{n}} of {{total}}", { n: idx + 1, total: path.steps.length })}
              </Text>
              <ManageButtons state={state} />
            </Group>
          }
        />
        <StepDots steps={path.steps} currentPageId={step.pageId} canOpenAll={state.exempt} />
        {!state.exempt && <StatsText stats={step.stats} />}
        <Group justify="space-between" wrap="wrap" gap="xs">
          <div style={{ flex: 1, minWidth: 200 }}>{status}</div>
          {!state.exempt && (nextNeedsDone || lastNeedsDone || step.done) && <DoneButton step={step} />}
        </Group>
      </Stack>
    </Paper>
  );
}

function SubBar({ state }: { state: ILearningPathPageState }) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const path = state.path!;
  const idx = path.steps.findIndex((s) => s.pageId === state.currentStepPageId);
  const step = path.steps[idx];
  if (!step) return null;
  return (
    <Paper withBorder radius="md" px="sm" py={6} mx="md" mb="sm" className="lt4-learning-path-bar">
      <Group gap={8} wrap="wrap">
        <IconRoute size={16} />
        <Text size="sm">
          {t("Part of step {{n}}", { n: idx + 1 })}{" "}
          <Anchor component={Link} to={buildPageUrl(spaceSlug, step.slugId, step.title ?? undefined)} size="sm">
            {stepTitle(step, t)}
          </Anchor>{" "}
          {t("in the learning path")}{" "}
          {path.parent.slugId && (
            <Anchor component={Link} to={buildPageUrl(spaceSlug, path.parent.slugId, path.parent.title ?? undefined)} size="sm">
              {stepTitle(path.parent, t)}
            </Anchor>
          )}
        </Text>
      </Group>
    </Paper>
  );
}
