// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Peer-Feedback verwalten (wer die Seite bearbeiten darf): Zuordnungen
 * verteilen, Fortschritt sehen, alle Bewertungen mit Namen lesen, einzelne
 * ausblenden, zurückgeben oder löschen und das Feedback freigeben.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  Loader,
  Modal,
  Rating,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowsShuffle,
  IconEye,
  IconEyeOff,
  IconRefresh,
  IconTrash,
  IconUsersGroup,
  IconUserPlus,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { peerAverages, peerOverall, PEER_RATING_MAX } from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import clozeClasses from "../cloze/cloze.module.css";
import {
  type IPeerOverviewReview,
  assignPeerReview,
  distributePeerReviews,
  getPeerOverview,
  moderatePeerReview,
  peerOverviewKey,
  releasePeerReviews,
} from "./peer-review-service";
import classes from "./freetext.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  freetextId: string;
  title?: string;
  onClose: () => void;
};

const STATUS: Record<string, { label: string; color: string }> = {
  open: { label: "Not started", color: "gray" },
  draft: { label: "In progress", color: "orange" },
  submitted: { label: "Submitted", color: "green" },
};

export default function PeerOverviewModal({ opened, pageId, freetextId, title, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "de-DE";
  const query = useQuery({
    queryKey: peerOverviewKey(pageId, freetextId),
    queryFn: () => getPeerOverview(pageId, freetextId),
    enabled: opened,
    refetchInterval: 30_000,
  });
  const data = query.data;
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>("answers");

  const reviews = data?.reviews ?? [];
  const criteria = data?.criteria ?? [];
  const submitted = reviews.filter((r) => r.status === "submitted");
  const fmt = (v: number | null) => (v === null ? "–" : v.toLocaleString(locale, { maximumFractionDigits: 1 }));

  // Liste der Antworten (alle Teilnehmenden + wer nur in Zuordnungen vorkommt)
  const targets = useMemo(() => {
    const map = new Map<string, { key: string; label: string | null; avatarUrl: string | null }>();
    for (const p of data?.participants ?? []) map.set(p.key, p);
    for (const r of reviews) {
      if (!map.has(r.targetKey)) map.set(r.targetKey, { key: r.targetKey, label: r.targetLabel, avatarUrl: null });
    }
    return [...map.values()];
  }, [data]);
  const reviewers = useMemo(() => {
    const map = new Map<string, { key: string; label: string | null }>();
    for (const p of data?.participants ?? []) map.set(p.key, p);
    for (const r of reviews) {
      if (!map.has(r.reviewerKey)) map.set(r.reviewerKey, { key: r.reviewerKey, label: r.reviewerLabel });
    }
    return [...map.values()].sort((a, b) => String(a.label ?? "").localeCompare(String(b.label ?? ""), "de"));
  }, [data]);

  useEffect(() => {
    if (!selectedKey && targets.length) setSelectedKey(targets[0].key);
  }, [targets.length]);

  const received = (key: string) => reviews.filter((r) => r.targetKey === key);
  const selectedReviews = selectedKey ? received(selectedKey) : [];
  const selectedVisible = selectedReviews.filter((r) => r.status === "submitted" && !r.hidden);
  const selectedAvg = peerAverages(selectedVisible, criteria);
  const nameOf = (label: string | null) => label || t("Deleted");
  const isGroup = data?.mode === "group";

  async function run(key: string, fn: () => Promise<any>, ok?: string) {
    setBusy(key);
    try {
      const res = await fn();
      await query.refetch();
      if (ok) notifications.show({ message: ok });
      return res;
    } catch (err: any) {
      notifications.show({ color: "red", message: err?.response?.data?.message || t("Something went wrong") });
    } finally {
      setBusy(null);
    }
  }

  const distribute = (reset = false) =>
    run(reset ? "reset" : "distribute", async () => {
      const res = await distributePeerReviews({ pageId, freetextId, reset });
      notifications.show({
        message: res.created
          ? t("{{count}} new assignments distributed", { count: res.created })
          : t("Everyone already has enough answers to review."),
      });
    });

  const confirmReset = () =>
    modals.openConfirmModal({
      title: t("Redistribute"),
      children: (
        <Text size="sm">
          {t("Assignments nobody has started yet are removed and distributed again. Started and submitted reviews stay.")}
        </Text>
      ),
      labels: { confirm: t("Redistribute"), cancel: t("Cancel") },
      onConfirm: () => distribute(true),
    });

  const moderate = (r: IPeerOverviewReview, action: "hide" | "show" | "reopen" | "delete") => {
    const go = () => run(`${action}-${r.id}`, () => moderatePeerReview({ pageId, reviewId: r.id, action }));
    if (action !== "delete") return go();
    modals.openConfirmModal({
      title: t("Delete review"),
      children: <Text size="sm">{t("Delete this assignment including the feedback written so far?")}</Text>,
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: go,
    });
  };

  const stars = (ratings: Record<string, number>) =>
    criteria.length > 0 && (
      <Stack gap={2}>
        {criteria.map((c) => (
          <Group key={c.id} justify="space-between" wrap="nowrap" gap="xs">
            <Text size="xs" c="dimmed">
              {c.label}
            </Text>
            <Rating count={PEER_RATING_MAX} value={ratings[c.id] ?? 0} readOnly size="xs" />
          </Group>
        ))}
      </Stack>
    );

  const reviewCard = (r: IPeerOverviewReview) => (
    <Box key={r.id} className={clsx(classes.peerReview, r.hidden && classes.peerHidden)}>
      <Group justify="space-between" wrap="nowrap" mb={4}>
        <Group gap="xs" wrap="nowrap">
          <Text size="sm" fw={500}>
            {t("from {{name}}", { name: nameOf(r.reviewerLabel) })}
          </Text>
          <Badge size="xs" variant="light" color={STATUS[r.status]?.color} tt="none">
            {t(STATUS[r.status]?.label ?? r.status)}
          </Badge>
          {r.hidden && (
            <Badge size="xs" variant="light" color="red" tt="none">
              {t("Hidden")}
            </Badge>
          )}
        </Group>
        <Group gap={2} wrap="nowrap">
          {r.status === "submitted" && (
            <Tooltip label={r.hidden ? t("Show to the author again") : t("Hide from the author")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => moderate(r, r.hidden ? "show" : "hide")}>
                {r.hidden ? <IconEye size={16} /> : <IconEyeOff size={16} />}
              </ActionIcon>
            </Tooltip>
          )}
          {r.status === "submitted" && (
            <Tooltip label={t("Reopen so it can be revised")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => moderate(r, "reopen")}>
                <IconArrowBackUp size={16} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={t("Delete review")} withArrow>
            <ActionIcon variant="subtle" color="red" onClick={() => moderate(r, "delete")}>
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      {r.status === "open" ? (
        <Text size="xs" c="dimmed">
          {t("Not started yet.")}
        </Text>
      ) : (
        <Stack gap={4}>
          {stars(r.ratings)}
          {r.praise && (
            <Text size="sm" className={clozeClasses.preWrap}>
              <b>👍 </b>
              {r.praise}
            </Text>
          )}
          {r.tip && (
            <Text size="sm" className={clozeClasses.preWrap}>
              <b>💡 </b>
              {r.tip}
            </Text>
          )}
        </Stack>
      )}
    </Box>
  );

  const visibilityText =
    data?.visibility === "immediately"
      ? t("Authors see feedback immediately")
      : data?.visibility === "released"
        ? t("Authors see feedback after you release it")
        : t("Authors see feedback after finishing their own reviews");

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="80rem"
      title={
        <Group gap="xs">
          <Text fw={600}>{t("Peer feedback")}</Text>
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
              {t("The page has not been saved with this task yet. Wait a moment and refresh.")}
            </Text>
          )}
          {data.found && !data.enabled && (
            <Text size="sm" c="orange">
              {t("Peer feedback is turned off for this task. Turn it on with the pencil.")}
            </Text>
          )}
          <Group justify="space-between" align="flex-start">
            <Stack gap={4}>
              <Group gap="xs">
                <Badge variant="light" color="blue" tt="none">
                  {t("{{count}} handed in", { count: data.participants.length })}
                </Badge>
                <Badge variant="light" color="green" tt="none">
                  {t("{{done}} of {{count}} reviews submitted", { done: submitted.length, count: reviews.length })}
                </Badge>
                {data.stillWriting > 0 && (
                  <Badge variant="light" color="gray" tt="none">
                    {t("{{count}} still writing", { count: data.stillWriting })}
                  </Badge>
                )}
              </Group>
              <Text size="xs" c="dimmed">
                {[
                  isGroup
                    ? t("Each group reviews {{count}} answers", { count: data.count })
                    : t("Everyone reviews {{count}} answers", { count: data.count }),
                  data.anonymous ? t("anonymous") : t("with names"),
                  visibilityText,
                ].join(" · ")}
              </Text>
            </Stack>
            <Group gap="xs">
              {data.visibility === "released" && (
                <Switch
                  label={t("Feedback released")}
                  checked={data.released}
                  disabled={busy === "release"}
                  onChange={(e) => {
                    const released = e.currentTarget.checked;
                    run("release", () => releasePeerReviews({ pageId, freetextId, released }),
                      released ? t("Feedback released") : undefined);
                  }}
                />
              )}
              {data.distributedAt && (
                <Button variant="default" size="xs" onClick={confirmReset} loading={busy === "reset"} disabled={!data.enabled}>
                  {t("Redistribute")}
                </Button>
              )}
              <Button
                size="xs"
                leftSection={<IconArrowsShuffle size={14} />}
                onClick={() => distribute(false)}
                loading={busy === "distribute"}
                disabled={!data.enabled || data.participants.length < 2}
              >
                {data.distributedAt ? t("Assign latecomers") : t("Distribute answers")}
              </Button>
              <Tooltip label={t("Refresh")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => query.refetch()}>
                  <IconRefresh size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>

          {!data.distributedAt && (
            <Alert variant="light" color="blue" p="xs">
              <Text size="sm">
                {data.participants.length < 2
                  ? t("At least two answers must be handed in before they can be distributed.")
                  : t("When enough answers are handed in, click \"Distribute answers\". Everyone who handed in gets answers of others to review. Latecomers can be added later.")}
              </Text>
            </Alert>
          )}

          <Tabs value={tab} onChange={setTab}>
            <Tabs.List>
              <Tabs.Tab value="answers">{t("Per answer")}</Tabs.Tab>
              <Tabs.Tab value="reviewers">{t("Per reviewer")}</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="answers" pt="sm">
              <Grid gap="md">
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <div className={classes.gradeList}>
                    {targets.length === 0 && (
                      <Text size="sm" c="dimmed">
                        {t("No answers yet.")}
                      </Text>
                    )}
                    {targets.map((p) => {
                      const list = received(p.key);
                      const done = list.filter((r) => r.status === "submitted" && !r.hidden);
                      const overall = peerOverall(peerAverages(done, criteria));
                      return (
                        <button
                          key={p.key}
                          type="button"
                          className={clsx(classes.gradeItem, p.key === selectedKey && classes.gradeItemActive)}
                          onClick={() => setSelectedKey(p.key)}
                        >
                          {isGroup ? (
                            <IconUsersGroup size={20} />
                          ) : (
                            <CustomAvatar avatarUrl={p.avatarUrl} name={p.label} size={24} />
                          )}
                          <Box style={{ flex: 1, minWidth: 0 }}>
                            <Text size="sm" truncate="end">
                              {nameOf(p.label)}
                            </Text>
                            <Text size="xs" c="dimmed">
                              {t("{{done}} of {{count}} reviews", { done: done.length, count: list.length })}
                            </Text>
                          </Box>
                          {overall !== null && (
                            <Badge size="sm" variant="light" color="yellow" tt="none">
                              ★ {fmt(overall)}
                            </Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 8 }}>
                  {!selectedKey ? (
                    <Text size="sm" c="dimmed">
                      {t("Select an answer on the left.")}
                    </Text>
                  ) : (
                    <Stack gap="sm">
                      <Text fw={600}>{nameOf(targets.find((p) => p.key === selectedKey)?.label ?? null)}</Text>
                      {selectedReviews[0]?.answer && (
                        <div className={clsx(classes.submittedText, classes.peerAnswer)}>{selectedReviews[0].answer}</div>
                      )}
                      {criteria.length > 0 && selectedVisible.length > 0 && (
                        <Box className={classes.peerCriteria}>
                          <Text size="xs" c="dimmed" mb={4}>
                            {t("Average of {{count}} reviews", { count: selectedVisible.length })}
                          </Text>
                          {criteria.map((c) => (
                            <Group key={c.id} justify="space-between" wrap="nowrap">
                              <Text size="sm">{c.label}</Text>
                              <Group gap={6} wrap="nowrap">
                                <Rating count={PEER_RATING_MAX} value={selectedAvg[c.id] ?? 0} fractions={10} readOnly size="sm" />
                                <Text size="xs" c="dimmed" w={28} ta="right">
                                  {fmt(selectedAvg[c.id])}
                                </Text>
                              </Group>
                            </Group>
                          ))}
                        </Box>
                      )}
                      {selectedReviews.length === 0 ? (
                        <Text size="sm" c="dimmed">
                          {t("Nobody has been assigned to review this answer yet.")}
                        </Text>
                      ) : (
                        selectedReviews.map(reviewCard)
                      )}
                    </Stack>
                  )}
                </Grid.Col>
              </Grid>
            </Tabs.Panel>

            <Tabs.Panel value="reviewers" pt="sm">
              <Table striped verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{isGroup ? t("Group") : t("Reviewer")}</Table.Th>
                    <Table.Th>{t("Assigned answers")}</Table.Th>
                    <Table.Th w={260}>{t("Add assignment")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {reviewers.map((rv) => {
                    const mine = reviews.filter((r) => r.reviewerKey === rv.key);
                    const options = targets
                      .filter((tg) => tg.key !== rv.key && !mine.some((m) => m.targetKey === tg.key))
                      .filter((tg) => data.participants.some((p) => p.key === tg.key))
                      .map((tg) => ({ value: tg.key, label: nameOf(tg.label) }));
                    return (
                      <Table.Tr key={rv.key}>
                        <Table.Td>
                          <Text size="sm">{nameOf(rv.label)}</Text>
                        </Table.Td>
                        <Table.Td>
                          <Group gap={4}>
                            {mine.length === 0 && (
                              <Text size="xs" c="dimmed">
                                {t("none")}
                              </Text>
                            )}
                            {mine.map((r) => (
                              <Badge
                                key={r.id}
                                variant="light"
                                color={STATUS[r.status]?.color}
                                tt="none"
                                style={{ cursor: "pointer" }}
                                onClick={() => {
                                  setSelectedKey(r.targetKey);
                                  setTab("answers");
                                }}
                              >
                                {nameOf(r.targetLabel)} · {t(STATUS[r.status]?.label ?? r.status)}
                              </Badge>
                            ))}
                          </Group>
                        </Table.Td>
                        <Table.Td>
                          <Select
                            size="xs"
                            placeholder={t("Choose answer")}
                            data={options}
                            value={null}
                            disabled={!options.length || !data.enabled}
                            leftSection={<IconUserPlus size={14} />}
                            comboboxProps={{ withinPortal: true }}
                            onChange={(v) =>
                              v &&
                              run(`assign-${rv.key}`, () =>
                                assignPeerReview({ pageId, freetextId, reviewerKey: rv.key, targetKey: v }),
                              )
                            }
                          />
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
              {reviewers.length === 0 && (
                <Text size="sm" c="dimmed" mt="sm">
                  {t("No answers yet.")}
                </Text>
              )}
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </Modal>
  );
}
