// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: gemeinsame Bausteine (Bedingungstexte, Schrittliste).
import { Group, Text, ThemeIcon, Tooltip, UnstyledButton } from "@mantine/core";
import { IconCheck, IconKey, IconLock, IconPlayerPlay } from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { atom, PrimitiveAtom } from "jotai";
import { buildPageUrl } from "@/features/page/page.utils";
import { formatPercent, ILearningPathRule, ILearningPathStep, IStepStats } from "./learning-path-service";

/** Welcher Dialog ist offen: Einstellungen (Seiten-ID) oder Fortschritt (Pfad-ID). */
export const learningPathModalAtom = atom(null as null | { kind: "settings"; pageId: string } | { kind: "progress"; pathId: string }) as PrimitiveAtom<
  null | { kind: "settings"; pageId: string } | { kind: "progress"; pathId: string }
>;

export function useRuleText() {
  const { t } = useTranslation();
  /** Kurzer Text der Bedingung, z. B. "mind. 60 % der Punkte" */
  const short = (rule: ILearningPathRule) => {
    switch (rule.type) {
      case "open":
        return t("Always open");
      case "done":
        return t("Previous step marked as done");
      case "answered":
        return t("All tasks of the previous step answered");
      case "score":
        return t("At least {{percent}} % of the points in the previous step", { percent: rule.minPercent ?? 60 });
    }
  };
  /** Erklärung für Lernende bezogen auf den Schritt davor */
  const explain = (rule: ILearningPathRule, prevTitle: string, fallbackToDone: boolean) => {
    if (fallbackToDone || rule.type === "done") {
      return t("Mark “{{title}}” as done.", { title: prevTitle });
    }
    switch (rule.type) {
      case "open":
        return t("Unlock “{{title}}” first.", { title: prevTitle });
      case "answered":
        return t("Answer all tasks in “{{title}}”.", { title: prevTitle });
      case "score":
        return t("Reach at least {{percent}} % of the points in “{{title}}”.", {
          title: prevTitle,
          percent: rule.minPercent ?? 60,
        });
    }
  };
  return { short, explain };
}

export function StatsText({ stats }: { stats: IStepStats | null }) {
  const { t } = useTranslation();
  if (!stats || !stats.blocks) return null;
  return (
    <Text size="xs" c="dimmed" component="span">
      {t("{{points}} of {{max}} points ({{percent}})", {
        points: Math.round(stats.points * 10) / 10,
        max: stats.maxPoints,
        percent: formatPercent(stats.percent),
      })}
      {" · "}
      {t("{{answered}} of {{blocks}} tasks answered", { answered: stats.answered, blocks: stats.blocks })}
      {stats.pending > 0 && ` · ${t("{{count}} waiting for feedback", { count: stats.pending })}`}
    </Text>
  );
}

export function stepTitle(step: { title: string | null }, t: (k: string) => string) {
  return step.title?.trim() || t("Untitled");
}

export function StepStatusIcon({ step, size = 22 }: { step: Pick<ILearningPathStep, "unlocked" | "passed" | "override">; size?: number }) {
  const { t } = useTranslation();
  if (!step.unlocked) {
    return (
      <Tooltip label={t("Locked")} withArrow>
        <ThemeIcon size={size} radius="xl" variant="light" color="gray">
          <IconLock size={size * 0.6} />
        </ThemeIcon>
      </Tooltip>
    );
  }
  if (step.passed) {
    return (
      <Tooltip label={t("Completed")} withArrow>
        <ThemeIcon size={size} radius="xl" color="green">
          <IconCheck size={size * 0.6} />
        </ThemeIcon>
      </Tooltip>
    );
  }
  return (
    <Tooltip label={step.override ? t("Unlocked by teacher") : t("Unlocked")} withArrow>
      <ThemeIcon size={size} radius="xl" variant="light" color="blue">
        {step.override ? <IconKey size={size * 0.6} /> : <IconPlayerPlay size={size * 0.6} />}
      </ThemeIcon>
    </Tooltip>
  );
}

/** Kleine Leiste mit einem Punkt je Schritt. */
export function StepDots({
  steps,
  currentPageId,
  canOpenAll,
}: {
  steps: ILearningPathStep[];
  currentPageId?: string | null;
  canOpenAll?: boolean;
}) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  return (
    <Group gap={6} wrap="wrap">
      {steps.map((s, i) => {
        const current = s.pageId === currentPageId;
        const color = !s.unlocked ? "var(--mantine-color-gray-4)" : s.passed ? "var(--mantine-color-green-6)" : "var(--mantine-color-blue-5)";
        const dot = (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: current ? 26 : 20,
              height: current ? 26 : 20,
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              color: s.unlocked ? "white" : "var(--mantine-color-gray-7)",
              background: color,
              outline: current ? "2px solid var(--mantine-color-blue-filled)" : undefined,
              outlineOffset: 2,
            }}
          >
            {s.unlocked ? i + 1 : <IconLock size={11} />}
          </span>
        );
        const label = `${i + 1}. ${stepTitle(s, t)}`;
        return (
          <Tooltip key={s.pageId} label={label} withArrow>
            {s.unlocked || canOpenAll ? (
              <UnstyledButton component={Link} to={buildPageUrl(spaceSlug, s.slugId, s.title ?? undefined)} aria-label={label}>
                {dot}
              </UnstyledButton>
            ) : (
              <span aria-label={label}>{dot}</span>
            )}
          </Tooltip>
        );
      })}
    </Group>
  );
}
