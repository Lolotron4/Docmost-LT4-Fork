// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Anhören und bewerten: links alle Aufnahmen (Person bzw. Gruppe) mit Status,
 * rechts Player, Feedback und Punkte. Nach dem Bewerten geht es zur nächsten
 * offenen Abgabe.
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
  IconMicrophoneOff,
  IconRefresh,
  IconTrash,
  IconUsersGroup,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { formatFreetextPoints, formatVoiceDuration, normalizeVoicePoints } from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import clozeClasses from "../cloze/cloze.module.css";
import {
  VOICE_STATUS_INFO,
  type IVoiceResultRow,
  getVoiceResults,
  gradeVoiceAnswer,
  resetVoiceAnswer,
  voiceAudioUrl,
  voiceResultsKey,
} from "./voice-service";
import VoicePlayer from "./voice-player";
import VoicePrompt from "./voice-prompt";
import classes from "./voice.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  voiceId: string;
  title?: string;
  onClose: () => void;
};

export default function VoiceGradeModal({ opened, pageId, voiceId, title, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "de-DE";
  const query = useQuery({
    queryKey: voiceResultsKey(pageId, voiceId),
    queryFn: () => getVoiceResults(pageId, voiceId),
    enabled: opened,
  });
  const data = query.data;
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => r.kind === data?.mode), [data]);
  const otherRows = useMemo(() => (data?.rows ?? []).filter((r) => r.kind !== data?.mode), [data]);
  const allRows = useMemo(() => [...rows, ...otherRows], [rows, otherRows]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = allRows.find((r) => r.scopeKey === selectedKey) ?? null;

  const [feedback, setFeedback] = useState("");
  const [points, setPoints] = useState<number | string>("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);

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
    draft: rows.filter((r) => r.status === "draft" && r.hasAudio).length,
  };
  const graded = rows.filter((r) => r.status === "graded" && r.points !== null);
  const avg = max > 0 && graded.length ? graded.reduce((s, r) => s + (r.points ?? 0), 0) / graded.length : null;
  const nameOf = (r: IVoiceResultRow) => r.label || t("Deleted");

  async function act(action: "grade" | "return" | "reopen" | "comment") {
    if (!selected) return;
    setBusy(action);
    try {
      const p = max > 0 ? normalizeVoicePoints(points, max) : null;
      await gradeVoiceAnswer({ pageId, voiceId, scopeKey: selected.scopeKey, action, points: p, feedback, notify });
      const fresh = await query.refetch();
      if (action === "grade" || action === "return") {
        const list = (fresh.data?.rows ?? []).filter((r) => r.kind === fresh.data?.mode);
        const idx = list.findIndex((r) => r.scopeKey === selected.scopeKey);
        const next =
          list.slice(idx + 1).find((r) => r.status === "submitted") ?? list.find((r) => r.status === "submitted");
        if (next) setSelectedKey(next.scopeKey);
        notifications.show({
          message: action === "grade" ? t("Recording graded") : t("Recording returned for revision"),
        });
      }
    } catch {
      notifications.show({ color: "red", message: t("Could not save") });
    } finally {
      setBusy(null);
    }
  }

  const remove = (r: IVoiceResultRow) =>
    modals.openConfirmModal({
      title: t("Delete recording"),
      children: (
        <Text size="sm">
          {t("Delete the recording of {{name}} including feedback and points? They can then record again from the start.", {
            name: nameOf(r),
          })}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await resetVoiceAnswer({ pageId, voiceId, scopeKey: r.scopeKey });
        setSelectedKey(null);
        query.refetch();
      },
    });

  const listItem = (r: IVoiceResultRow) => (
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
            : r.hasAudio
              ? formatVoiceDuration(r.durationMs)
              : t("No recording")}
        </Text>
      </Box>
      <Badge size="xs" variant="light" color={VOICE_STATUS_INFO[r.status].color} tt="none">
        {t(VOICE_STATUS_INFO[r.status].label)}
      </Badge>
    </button>
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="72rem"
      title={
        <Group gap="xs">
          <Text fw={600}>{t("Listen and grade")}</Text>
          {title && <Text c="dimmed">· {title}</Text>}
        </Group>
      }
    >
      {query.isLoading && <Loader size="sm" />}
      {query.isError && <Text c="red">{t("Could not load results.")}</Text>}
      {data && (
        <Stack gap="sm">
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
                  {t("{{count}} not handed in", { count: counts.draft })}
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
              {(data.promptText || data.question) && (
                <Button size="xs" variant="subtle" onClick={() => setPromptOpen((v) => !v)}>
                  {promptOpen ? t("Hide task") : t("Show task")}
                </Button>
              )}
              {data.sampleSolution && (
                <Button size="xs" variant="subtle" leftSection={<IconBulb size={14} />} onClick={() => setSolutionOpen((v) => !v)}>
                  {solutionOpen ? t("Hide criteria") : t("Show criteria")}
                </Button>
              )}
              <Tooltip label={t("Refresh")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => query.refetch()}>
                  <IconRefresh size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <Collapse expanded={promptOpen}>
            {data.question && (
              <Text size="sm" className={clozeClasses.preWrap}>
                {data.question}
              </Text>
            )}
            {data.promptText && (
              <VoicePrompt text={data.promptText} lang={data.promptLang} voiceId={`grade-${voiceId}`} canListen />
            )}
          </Collapse>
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
                    {t("No recordings yet.")}
                  </Text>
                )}
                {rows.map(listItem)}
                {otherRows.length > 0 && (
                  <>
                    <Text size="xs" c="dimmed" mt="sm" mb={4}>
                      {data.mode === "group" ? t("Earlier answers per person") : t("Earlier answers per group")}
                    </Text>
                    {otherRows.map(listItem)}
                  </>
                )}
                {data.missing.length > 0 && (
                  <Box className={clozeClasses.missing} mt="sm">
                    <Text size="xs" fw={500} mb={6}>
                      {data.mode === "group"
                        ? t("Groups without a recording ({{count}})", { count: data.missing.length })
                        : t("No recording yet ({{count}})", { count: data.missing.length })}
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
                  {t("Select a recording on the left.")}
                </Text>
              ) : (
                <Stack gap="sm">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="xs" wrap="nowrap">
                      <Text fw={600}>{nameOf(selected)}</Text>
                      <Badge variant="light" color={VOICE_STATUS_INFO[selected.status].color} tt="none">
                        {t(VOICE_STATUS_INFO[selected.status].label)}
                      </Badge>
                    </Group>
                    <Tooltip label={t("Delete recording")} withArrow>
                      <ActionIcon variant="subtle" color="red" onClick={() => remove(selected)}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                  <Text size="xs" c="dimmed">
                    {t("Attempt {{count}}", { count: selected.attempts })}
                    {selected.submittedAt &&
                      ` · ${t("Submitted {{date}}", { date: timeAgo(new Date(selected.submittedAt)) })}`}
                    {!selected.submittedAt && ` · ${t("Last change")}: ${timeAgo(new Date(selected.updatedAt))}`}
                    {selected.kind === "group" &&
                      selected.updatedByName &&
                      ` · ${t("Recorded by {{name}}", { name: selected.updatedByName })}`}
                  </Text>
                  {selected.hasAudio ? (
                    <VoicePlayer
                      key={selected.scopeKey + selected.updatedAt}
                      src={voiceAudioUrl(pageId, voiceId, selected.scopeKey, selected.updatedAt)}
                      durationMs={selected.durationMs}
                    />
                  ) : (
                    <Group gap="xs" c="dimmed">
                      <IconMicrophoneOff size={16} />
                      <Text size="sm">{t("The recording was deleted.")}</Text>
                    </Group>
                  )}
                  {selected.status === "draft" && selected.hasAudio && (
                    <Text size="xs" c="orange">
                      {t("Not handed in yet. You can still give feedback or grade it.")}
                    </Text>
                  )}

                  <Textarea
                    label={t("Feedback")}
                    placeholder={t("e.g. pronunciation, fluency, what to practise next ...")}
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
                        rightSection={
                          <Text size="xs" c="dimmed" pr={6}>
                            / {formatFreetextPoints(max, locale)}
                          </Text>
                        }
                        rightSectionWidth={48}
                      />
                    ) : (
                      <Text size="xs" c="dimmed">
                        {t("This task has no points, only feedback.")}
                      </Text>
                    )}
                    <Checkbox label={t("Notify")} checked={notify} onChange={(e) => setNotify(e.currentTarget.checked)} />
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
