// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bewerten: links alle Antworten (Person bzw. Gruppe) mit Status, rechts die
 * gewählte Antwort mit Feedback und Punkten. Nach dem Bewerten springt die
 * Ansicht zur nächsten offenen Abgabe.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Collapse,
  Grid,
  Group,
  Loader,
  Modal,
  NumberInput,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconBulb,
  IconCheck,
  IconDeviceFloppy,
  IconLockOpen,
  IconRefresh,
  IconTrash,
  IconUsersGroup,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  formatFreetextPoints,
  normalizeFreetextPoints,
  peerAverages,
  peerOverall,
  PEER_RATING_MAX,
} from "@docmost/editor-ext";
import { getPeerOverview, peerOverviewKey } from "./peer-review-service";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import clozeClasses from "../cloze/cloze.module.css";
import {
  FREETEXT_STATUS_INFO,
  type IFreetextResultRow,
  freetextResultsKey,
  getFreetextResults,
  gradeFreetextAnswer,
  resetFreetextAnswer,
} from "./freetext-service";
import classes from "./freetext.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  freetextId: string;
  title?: string;
  /** Peer-Feedback eingeschaltet: Bewertungen der Mitschüler beim Bewerten zeigen */
  peerEnabled?: boolean;
  onClose: () => void;
};

export default function FreetextGradeModal({ opened, pageId, freetextId, title, peerEnabled, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "de-DE";
  const query = useQuery({
    queryKey: freetextResultsKey(pageId, freetextId),
    queryFn: () => getFreetextResults(pageId, freetextId),
    enabled: opened,
  });
  const data = query.data;
  const rows = useMemo(
    () => (data?.rows ?? []).filter((r) => r.kind === data?.mode),
    [data],
  );
  const otherRows = useMemo(
    () => (data?.rows ?? []).filter((r) => r.kind !== data?.mode),
    [data],
  );
  const allRows = useMemo(() => [...rows, ...otherRows], [rows, otherRows]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = allRows.find((r) => r.scopeKey === selectedKey) ?? null;

  const [feedback, setFeedback] = useState("");
  const [points, setPoints] = useState<number | string>("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [peerOpen, setPeerOpen] = useState(false);
  const peer = useQuery({
    queryKey: peerOverviewKey(pageId, freetextId),
    queryFn: () => getPeerOverview(pageId, freetextId),
    enabled: opened && !!peerEnabled,
  });

  // erste offene Abgabe vorauswählen
  useEffect(() => {
    if (!data || selectedKey) return;
    const first = rows.find((r) => r.status === "submitted") ?? rows[0] ?? otherRows[0];
    if (first) setSelectedKey(first.scopeKey);
  }, [data]);

  useEffect(() => {
    setFeedback(selected?.feedback ?? "");
    setPoints(selected?.points ?? "");
  }, [selected?.scopeKey, selected?.gradedAt, selected?.status]);

  const max = data?.maxPoints ?? 0;
  const counts = {
    submitted: rows.filter((r) => r.status === "submitted").length,
    graded: rows.filter((r) => r.status === "graded").length,
    returned: rows.filter((r) => r.status === "returned").length,
    draft: rows.filter((r) => r.status === "draft").length,
  };
  const graded = rows.filter((r) => r.status === "graded" && r.points !== null);
  const avg = max > 0 && graded.length
    ? graded.reduce((s, r) => s + (r.points ?? 0), 0) / graded.length
    : null;

  const nameOf = (r: IFreetextResultRow) => r.label || t("Deleted");

  async function act(action: "grade" | "return" | "reopen" | "comment") {
    if (!selected) return;
    setBusy(action);
    try {
      const p = max > 0 ? normalizeFreetextPoints(points, max) : null;
      await gradeFreetextAnswer({
        pageId,
        freetextId,
        scopeKey: selected.scopeKey,
        action,
        points: p,
        feedback,
        notify,
      });
      const fresh = await query.refetch();
      if (action === "grade" || action === "return") {
        // weiter zur nächsten offenen Abgabe
        const list = (fresh.data?.rows ?? []).filter((r) => r.kind === fresh.data?.mode);
        const idx = list.findIndex((r) => r.scopeKey === selected.scopeKey);
        const next =
          list.slice(idx + 1).find((r) => r.status === "submitted") ??
          list.find((r) => r.status === "submitted");
        if (next) setSelectedKey(next.scopeKey);
        notifications.show({
          message: action === "grade" ? t("Answer graded") : t("Answer returned for revision"),
        });
      }
    } catch {
      notifications.show({ color: "red", message: t("Could not save") });
    } finally {
      setBusy(null);
    }
  }

  const remove = (r: IFreetextResultRow) =>
    modals.openConfirmModal({
      title: t("Delete answer"),
      children: (
        <Text size="sm">
          {t("Delete the answer of {{name}} including feedback and points? They can then start again.", {
            name: nameOf(r),
          })}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await resetFreetextAnswer({ pageId, freetextId, scopeKey: r.scopeKey });
        setSelectedKey(null);
        query.refetch();
      },
    });

  const listItem = (r: IFreetextResultRow) => (
    <button
      key={r.scopeKey}
      type="button"
      className={clsx(classes.gradeItem, r.scopeKey === selectedKey && classes.gradeItemActive)}
      onClick={() => setSelectedKey(r.scopeKey)}
    >
      {r.kind === "person" ? (
        <CustomAvatar avatarUrl={r.avatarUrl} name={r.label} size={24} />
      ) : (
        <IconUsersGroup size={20} />
      )}
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text size="sm" truncate="end">
          {nameOf(r)}
        </Text>
        <Text size="xs" c="dimmed">
          {r.status === "graded" && max > 0 && r.points !== null
            ? `${formatFreetextPoints(r.points, locale)} / ${formatFreetextPoints(r.maxPoints ?? max, locale)}`
            : t("{{count}} words", { count: r.words })}
        </Text>
      </Box>
      <Badge size="xs" variant="light" color={FREETEXT_STATUS_INFO[r.status].color} tt="none">
        {t(FREETEXT_STATUS_INFO[r.status].label)}
      </Badge>
    </button>
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="80rem"
      title={
        <Group gap="xs">
          <Text fw={600}>{t("Grade answers")}</Text>
          {title && <Text c="dimmed">· {title}</Text>}
        </Group>
      }
    >
      {query.isLoading && <Loader size="sm" />}
      {query.isError && <Text c="red">{t("Could not load results.")}</Text>}
      {data && (
        <Stack gap="sm">
          {!data.found && (
            <Text size="sm" c="orange">
              {t("The page has not been saved with this task yet. Points can be given after saving.")}
            </Text>
          )}
          <Group justify="space-between">
            <Group gap="xs">
              <Badge variant="light" color="blue" tt="none">
                {t("{{count}} to grade", { count: counts.submitted })}
              </Badge>
              <Badge variant="light" color="green" tt="none">
                {t("{{count}} graded", { count: counts.graded })}
              </Badge>
              {counts.returned > 0 && (
                <Badge variant="light" color="orange" tt="none">
                  {t("{{count}} in revision", { count: counts.returned })}
                </Badge>
              )}
              {counts.draft > 0 && (
                <Badge variant="light" color="gray" tt="none">
                  {t("{{count}} still writing", { count: counts.draft })}
                </Badge>
              )}
              {avg !== null && (
                <Text size="sm" c="dimmed">
                  {t("Average {{points}} of {{max}} points", {
                    points: formatFreetextPoints(Math.round(avg * 10) / 10, locale),
                    max: formatFreetextPoints(max, locale),
                  })}
                </Text>
              )}
            </Group>
            <Group gap={4}>
              {data.sampleSolution && (
                <Button
                  size="xs"
                  variant="subtle"
                  leftSection={<IconBulb size={14} />}
                  onClick={() => setSolutionOpen((v) => !v)}
                >
                  {solutionOpen ? t("Hide sample solution") : t("Show sample solution")}
                </Button>
              )}
              <Tooltip label={t("Refresh")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => query.refetch()}>
                  <IconRefresh size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          {data.sampleSolution && (
            <Collapse expanded={solutionOpen}>
              <Box className={classes.solution} mt={0}>
                <Text size="sm" className={clozeClasses.preWrap}>
                  {data.sampleSolution}
                </Text>
              </Box>
            </Collapse>
          )}

          <Grid gap="md">
            <Grid.Col span={{ base: 12, sm: 4 }}>
              <div className={classes.gradeList}>
                {allRows.length === 0 && (
                  <Text size="sm" c="dimmed">
                    {t("No answers yet.")}
                  </Text>
                )}
                {rows.map(listItem)}
                {otherRows.length > 0 && (
                  <>
                    <Text size="xs" c="dimmed" mt="sm" mb={4}>
                      {data.mode === "group"
                        ? t("Earlier answers per person")
                        : t("Earlier answers per group")}
                    </Text>
                    {otherRows.map(listItem)}
                  </>
                )}
                {data.missing.length > 0 && (
                  <Box className={clozeClasses.missing} mt="sm">
                    <Text size="xs" fw={500} mb={6}>
                      {data.mode === "group"
                        ? t("Groups without an answer ({{count}})", { count: data.missing.length })
                        : t("No answer yet ({{count}})", { count: data.missing.length })}
                    </Text>
                    <Group gap={4}>
                      {data.missing.map((u) => (
                        <Badge key={u.id} variant="default" tt="none" radius="sm" size="sm">
                          {u.name}
                        </Badge>
                      ))}
                    </Group>
                  </Box>
                )}
              </div>
            </Grid.Col>

            <Grid.Col span={{ base: 12, sm: 8 }}>
              {!selected ? (
                <Text size="sm" c="dimmed">
                  {t("Select an answer on the left.")}
                </Text>
              ) : (
                <Stack gap="sm">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="xs" wrap="nowrap">
                      <Text fw={600}>{nameOf(selected)}</Text>
                      <Badge variant="light" color={FREETEXT_STATUS_INFO[selected.status].color} tt="none">
                        {t(FREETEXT_STATUS_INFO[selected.status].label)}
                      </Badge>
                    </Group>
                    <Tooltip label={t("Delete answer")} withArrow>
                      <ActionIcon variant="subtle" color="red" onClick={() => remove(selected)}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                  <Text size="xs" c="dimmed">
                    {t("{{count}} words", { count: selected.words })}
                    {selected.submittedAt && ` · ${t("Submitted {{date}}", { date: timeAgo(new Date(selected.submittedAt)) })}`}
                    {!selected.submittedAt && ` · ${t("Last change")}: ${timeAgo(new Date(selected.updatedAt))}`}
                    {selected.kind === "group" && selected.updatedByName &&
                      ` · ${t("Last change by {{name}}", { name: selected.updatedByName })}`}
                  </Text>
                  <div className={clsx(classes.submittedText, classes.gradeDetailAnswer)}>
                    {selected.answer || "—"}
                  </div>
                  {peerEnabled && peer.data && (() => {
                    const list = peer.data.reviews.filter(
                      (r) => r.targetKey === selected.scopeKey && r.status === "submitted" && !r.hidden,
                    );
                    if (!list.length) return null;
                    const avg = peerAverages(list, peer.data.criteria);
                    const overall = peerOverall(avg);
                    return (
                      <Box className={classes.peerCriteria}>
                        <Group gap="xs" style={{ cursor: "pointer" }} onClick={() => setPeerOpen((v) => !v)}>
                          <Text size="sm" fw={500}>
                            {t("Peer feedback")}
                          </Text>
                          {overall !== null && (
                            <Badge size="sm" variant="light" color="yellow" tt="none">
                              ★ {formatFreetextPoints(overall, locale)} / {PEER_RATING_MAX}
                            </Badge>
                          )}
                          <Text size="xs" c="dimmed">
                            {t("Average of {{count}} reviews", { count: list.length })}
                          </Text>
                        </Group>
                        <Collapse expanded={peerOpen}>
                          <Stack gap={4} mt={6}>
                            {peer.data.criteria.map((c) => (
                              <Text key={c.id} size="xs">
                                {c.label}: <b>{avg[c.id] === null ? "–" : formatFreetextPoints(avg[c.id], locale)}</b>
                              </Text>
                            ))}
                            {list.map((r) => (
                              <Text key={r.id} size="xs" className={clozeClasses.preWrap}>
                                <b>{r.reviewerLabel || t("Deleted")}:</b> {r.praise && `👍 ${r.praise} `}
                                {r.tip && `💡 ${r.tip}`}
                              </Text>
                            ))}
                          </Stack>
                        </Collapse>
                      </Box>
                    );
                  })()}
                  {selected.status === "draft" && (
                    <Text size="xs" c="orange">
                      {t("Not handed in yet. You can still give feedback or grade it.")}
                    </Text>
                  )}

                  <Textarea
                    label={t("Feedback")}
                    placeholder={t("What is good, what could be better?")}
                    value={feedback}
                    onChange={(e) => setFeedback(e.currentTarget.value)}
                    autosize
                    minRows={3}
                    maxRows={10}
                  />
                  <Group align="flex-end" justify="space-between">
                    {max > 0 ? (
                      <NumberInput
                        label={t("Points")}
                        w={160}
                        min={0}
                        max={max}
                        step={0.5}
                        decimalScale={1}
                        decimalSeparator=","
                        value={points}
                        onChange={(v) => setPoints(typeof v === "bigint" ? Number(v) : v)}
                        rightSection={<Text size="xs" c="dimmed" pr={6}>/ {formatFreetextPoints(max, locale)}</Text>}
                        rightSectionWidth={48}
                      />
                    ) : (
                      <Text size="xs" c="dimmed">
                        {t("This task has no points, only feedback.")}
                      </Text>
                    )}
                    <Checkbox
                      label={t("Notify")}
                      checked={notify}
                      onChange={(e) => setNotify(e.currentTarget.checked)}
                    />
                  </Group>
                  <Group gap="xs" justify="flex-end">
                    {selected.status === "graded" && (
                      <Button
                        variant="subtle"
                        color="gray"
                        leftSection={<IconLockOpen size={16} />}
                        loading={busy === "reopen"}
                        onClick={() => act("reopen")}
                      >
                        {t("Withdraw grade")}
                      </Button>
                    )}
                    {selected.status === "graded" && (
                      <Button
                        variant="default"
                        leftSection={<IconDeviceFloppy size={16} />}
                        loading={busy === "comment"}
                        onClick={() => act("comment")}
                      >
                        {t("Save changes")}
                      </Button>
                    )}
                    <Button
                      variant="light"
                      color="orange"
                      leftSection={<IconArrowBackUp size={16} />}
                      loading={busy === "return"}
                      disabled={!feedback.trim()}
                      onClick={() => act("return")}
                    >
                      {t("Return for revision")}
                    </Button>
                    {selected.status !== "graded" && (
                      <Button
                        leftSection={<IconCheck size={16} />}
                        loading={busy === "grade"}
                        disabled={max > 0 && (points === "" || points === null)}
                        onClick={() => act("grade")}
                      >
                        {t("Grade")}
                      </Button>
                    )}
                  </Group>
                </Stack>
              )}
            </Grid.Col>
          </Grid>
        </Stack>
      )}
    </Modal>
  );
}
