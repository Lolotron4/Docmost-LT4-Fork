// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: Anzeige statt der Seite, solange ein Schritt gesperrt ist.
import { useEffect, useRef } from "react";
import { Button, Center, Group, Loader, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconArrowLeft, IconLock, IconRoute } from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { buildPageUrl } from "@/features/page/page.utils";
import { useLearningPathPageState } from "./learning-path-service";
import { StatsText, StepDots, stepTitle, useRuleText } from "./learning-path-ui";

export function LearningPathLocked({ pageId, onUnlocked }: { pageId: string; onUnlocked: () => void }) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const { explain } = useRuleText();
  // regelmäßig nachsehen: wird der Schritt freigeschaltet, Seite neu laden
  const { data, isPending } = useLearningPathPageState(pageId, true);
  const notified = useRef(false);

  useEffect(() => {
    if (data && !data.locked && !notified.current) {
      notified.current = true;
      onUnlocked();
    }
  }, [data, onUnlocked]);

  if (isPending) {
    return (
      <Center py="xl">
        <Loader size="sm" />
      </Center>
    );
  }

  const path = data?.path;
  const steps = path?.steps ?? [];
  const idx = steps.findIndex((s) => s.pageId === data?.currentStepPageId);
  // Der erste gesperrte Schritt bis hierhin bestimmt, was zu tun ist
  const firstLocked = steps.findIndex((s, i) => !s.unlocked && i <= (idx < 0 ? steps.length - 1 : idx));
  const blocking = firstLocked > 0 ? steps[firstLocked] : null;
  const prev = firstLocked > 0 ? steps[firstLocked - 1] : null;
  const current = idx >= 0 ? steps[idx] : null;

  return (
    <Center px="md" py={60}>
      <Paper withBorder radius="lg" p="xl" maw={560} w="100%" className="lt4-learning-path-locked">
        <Stack gap="md" align="center" ta="center">
          <ThemeIcon size={64} radius="xl" variant="light" color="gray">
            <IconLock size={34} />
          </ThemeIcon>
          <Title order={3}>{t("This step is still locked")}</Title>
          {path && (
            <Group gap={6} justify="center">
              <IconRoute size={16} />
              <Text size="sm" c="dimmed">
                {t("Learning path")}: <b>{stepTitle(path.parent, t)}</b>
                {current && ` · ${t("Step {{n}} of {{total}}", { n: idx + 1, total: steps.length })}: ${stepTitle(current, t)}`}
              </Text>
            </Group>
          )}
          {blocking && prev && (
            <Stack gap={4} align="center">
              <Text size="sm">
                {firstLocked !== idx && current
                  ? t("First unlock step {{n}}: {{title}}.", { n: firstLocked + 1, title: stepTitle(blocking, t) })
                  : null}{" "}
                {explain(blocking.rule, stepTitle(prev, t), blocking.fallbackToDone)}
              </Text>
              <StatsText stats={prev.stats} />
            </Stack>
          )}
          {steps.length > 0 && <StepDots steps={steps} currentPageId={data?.currentStepPageId} />}
          <Group justify="center" gap="sm">
            {prev && (
              <Button
                component={Link}
                to={buildPageUrl(spaceSlug, prev.slugId, prev.title ?? undefined)}
                leftSection={<IconArrowLeft size={16} />}
              >
                {t("Go to “{{title}}”", { title: stepTitle(prev, t) })}
              </Button>
            )}
            {path?.parent.slugId && (
              <Button
                variant="default"
                component={Link}
                to={buildPageUrl(spaceSlug, path.parent.slugId, path.parent.title ?? undefined)}
              >
                {t("Overview")}
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {t("This page opens automatically as soon as the step is unlocked.")}
          </Text>
        </Stack>
      </Paper>
    </Center>
  );
}
