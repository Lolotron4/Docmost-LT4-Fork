// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sprachaufnahme-Aufgabe im Editor. Lernende (auch mit Leserecht) nehmen eine
 * Antwort auf, hören sie sich an, nehmen ggf. neu auf und geben ab. Wer die
 * Seite bearbeiten darf, hört über das Bewerten-Symbol alle Aufnahmen an,
 * gibt Feedback und vergibt Punkte.
 */
import { useEffect, useMemo, useState } from "react";
import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Collapse,
  Group,
  Indicator,
  NativeSelect,
  Progress,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconBulb,
  IconChecklist,
  IconMicrophone,
  IconPencil,
  IconRefresh,
  IconSend,
  IconTrash,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type VoiceAnswerAttributes,
  type VoiceStatus,
  formatFreetextPoints,
  voiceAttemptsLeft,
  voiceIsLocked,
  voiceMaxAttempts,
  voiceMaxPoints,
  voiceMaxSeconds,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getClozeGroups } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import {
  VOICE_STATUS_INFO,
  type VoiceScope,
  discardVoiceAnswer,
  getMyVoiceAnswers,
  readLocalGroup,
  submitVoiceAnswer,
  uploadVoiceAnswer,
  voiceAudioUrl,
  voiceMineKey,
  withdrawVoiceAnswer,
  writeLocalGroup,
} from "./voice-service";
import type { Recording } from "./use-voice-recorder";
import VoiceEditModal from "./voice-edit-modal";
import VoiceGradeModal from "./voice-grade-modal";
import VoicePlayer from "./voice-player";
import VoicePrompt from "./voice-prompt";
import VoiceRecorderPanel from "./voice-recorder-panel";
import classes from "./voice.module.css";

export default function VoiceView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t, i18n } = useTranslation();
  const attrs = node.attrs as VoiceAnswerAttributes;
  const voiceId = attrs.voiceId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();
  const mode: VoiceScope = attrs.saveMode === "group" ? "group" : "person";
  const maxPoints = voiceMaxPoints(attrs);
  const maxSeconds = voiceMaxSeconds(attrs);
  const maxAttempts = voiceMaxAttempts(attrs);
  const locale = i18n.resolvedLanguage || "de-DE";

  const mine = useQuery({
    queryKey: voiceMineKey(pageId || ""),
    queryFn: () => getMyVoiceAnswers(pageId!),
    enabled: serverMode,
    staleTime: mode === "group" ? 5_000 : 30_000,
    refetchInterval: mode === "group" ? 15_000 : 60_000,
    retry: 1,
  });
  const useServer = serverMode && !mine.isError;

  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    const allowed = Array.isArray(attrs.groupIds) ? attrs.groupIds : [];
    return allowed.length ? all.filter((g) => allowed.includes(g.id)) : all;
  }, [mine.data?.groups, attrs.groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(voiceId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;
  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey = mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.voiceId === voiceId && i.scopeKey === scopeKey) ?? null,
    [mine.data, voiceId, scopeKey],
  );
  const status: VoiceStatus = serverItem?.status ?? "draft";
  const locked = useServer && voiceIsLocked(status);

  const [localRec, setLocalRec] = useState<Recording | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [gradeOpen, setGradeOpen] = useState(false);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => () => {
    if (localRec) URL.revokeObjectURL(localRec.url);
  }, [localRec]);

  useEffect(() => {
    const storage = (editor.storage as any)?.voiceAnswer;
    if (storage?.autoOpenId && storage.autoOpenId === voiceId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [voiceId]);

  const canEdit = editor.isEditable;
  const canGrade = useServer && canEdit && !!mine.data?.canEdit;
  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  const toGrade = canGrade ? mine.data?.toGrade?.[voiceId] ?? 0 : 0;
  const attempts = serverItem?.attempts ?? 0;
  const attemptsLeft = voiceAttemptsLeft(maxAttempts, attempts);
  const canRecord =
    !locked && !noGroup && (attemptsLeft === null || attemptsLeft > 0 || status === "returned");

  const setItem = (saved: any) =>
    queryClient.setQueryData(voiceMineKey(pageId!), (old: any) =>
      old
        ? {
            ...old,
            items: [
              ...old.items.filter((i: any) => !(i.voiceId === voiceId && i.scopeKey === scopeKey)),
              ...(saved ? [saved] : []),
            ],
          }
        : old,
    );

  async function upload(rec: Recording) {
    if (!useServer || !pageId || !voiceId) return;
    if (mode === "group" && !activeGroupId) return;
    setUploading(0);
    setUploadFailed(false);
    try {
      const saved = await uploadVoiceAnswer({
        pageId,
        voiceId,
        scope: mode,
        groupId: activeGroupId,
        durationMs: rec.durationMs,
        blob: rec.blob,
        mimeType: rec.mimeType,
        onProgress: (p) => setUploading(p),
      });
      setItem(saved);
      setLocalRec(null);
      queryClient.invalidateQueries({ queryKey: ["lt4-voice-results", pageId, voiceId] });
    } catch (err: any) {
      setUploadFailed(true);
      notifications.show({
        color: "red",
        message: err?.response?.data?.message || t("Could not save the recording"),
      });
      if (err?.response?.status === 409) queryClient.invalidateQueries({ queryKey: voiceMineKey(pageId) });
    } finally {
      setUploading(null);
    }
  }

  function onRecorded(rec: Recording) {
    setLocalRec((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return rec;
    });
    if (useServer) upload(rec);
  }

  const scopeRef = () => ({ pageId: pageId!, voiceId, scope: mode, groupId: activeGroupId });

  function submit() {
    modals.openConfirmModal({
      title: t("Hand in recording"),
      children: (
        <Text size="sm">
          {mode === "group"
            ? t("Hand in this recording for your group? After that, nobody in the group can change it unless it is returned for revision.")
            : t("Hand in your recording? After that, you can no longer change it unless it is returned for revision.")}
        </Text>
      ),
      labels: { confirm: t("Hand in"), cancel: t("Cancel") },
      onConfirm: async () => {
        setBusy("submit");
        try {
          setItem(await submitVoiceAnswer(scopeRef()));
          notifications.show({ message: t("Recording handed in") });
        } catch (err: any) {
          notifications.show({ color: "red", message: err?.response?.data?.message || t("Could not hand in") });
        } finally {
          setBusy(null);
        }
      },
    });
  }

  async function withdraw() {
    setBusy("withdraw");
    try {
      setItem(await withdrawVoiceAnswer(scopeRef()));
    } catch {
      notifications.show({ color: "red", message: t("Could not withdraw the submission") });
    } finally {
      setBusy(null);
    }
  }

  function discard() {
    modals.openConfirmModal({
      title: t("Delete recording"),
      children: (
        <Text size="sm">
          {maxAttempts > 0
            ? t("Delete your recording? The attempt still counts.")
            : t("Delete your recording?")}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        setBusy("discard");
        try {
          setItem(await discardVoiceAnswer(scopeRef()));
        } catch {
          notifications.show({ color: "red", message: t("Could not delete") });
        } finally {
          setBusy(null);
        }
      },
    });
  }

  const hasServerAudio = useServer && !!serverItem?.hasAudio;
  const showFeedback =
    useServer && !!serverItem && (status === "graded" || status === "returned" || !!serverItem.feedback);
  const solutionVisible =
    !!attrs.sampleSolution &&
    (canGrade || attrs.solutionMode === "always" || (attrs.solutionMode === "afterGrading" && status === "graded"));
  const dateFmt = (d: string | null) =>
    d ? new Date(d).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : "";

  const attemptHint =
    attemptsLeft === null
      ? null
      : status === "returned" && attemptsLeft === 0
        ? t("New attempt allowed after revision request")
        : t("{{left}} of {{max}} attempts left", { left: attemptsLeft, max: maxAttempts });

  return (
    <NodeViewWrapper
      className={clsx(clozeClasses.wrapper, selected && canEdit && clozeClasses.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconMicrophone size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || t("Voice recording")}</Text>
          {maxPoints > 0 && (
            <Text size="sm" c="dimmed">
              {t("{{points}} points", { points: formatFreetextPoints(maxPoints, locale) })}
            </Text>
          )}
        </Group>
        <Group gap={6} wrap="nowrap" data-voice-interactive>
          {mode === "group" && useServer && eligibleGroups.length > 1 && (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              aria-label={t("Group")}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setGroupId(id);
                writeLocalGroup(voiceId, id);
              }}
            />
          )}
          {mode === "group" && useServer && eligibleGroups.length === 1 && (
            <Badge variant="light" color="teal" tt="none" radius="sm">
              {eligibleGroups[0].name}
            </Badge>
          )}
          {useServer && serverItem?.hasAudio && (
            <Badge variant="light" color={VOICE_STATUS_INFO[status].color} tt="none" radius="sm">
              {t(VOICE_STATUS_INFO[status].label)}
            </Badge>
          )}
          {canGrade && (
            <Tooltip
              label={toGrade ? t("{{count}} recordings waiting for feedback", { count: toGrade }) : t("Listen and grade")}
              withArrow
            >
              <Indicator label={toGrade} size={16} color="red" disabled={!toGrade} offset={4} inline>
                <ActionIcon variant="subtle" color="gray" onClick={() => setGradeOpen(true)} aria-label={t("Listen and grade")}>
                  <IconChecklist size={18} />
                </ActionIcon>
              </Indicator>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip label={t("Edit voice recording task")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit voice recording task")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {attrs.question ? (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>
            {attrs.question}
          </Text>
        </Box>
      ) : (
        !attrs.promptText && (
          <Text size="sm" c="dimmed">
            {canEdit ? t("No task yet. Click the pencil to write the task.") : t("This task is still empty.")}
          </Text>
        )
      )}

      {attrs.promptText && (
        <VoicePrompt
          text={attrs.promptText}
          lang={attrs.promptLang}
          voiceId={voiceId}
          canListen={attrs.allowListen !== false || canEdit}
          teacherHint={attrs.allowListen === false && canEdit}
        />
      )}

      {noGroup && (
        <Text size="sm" c="orange" mt="sm">
          {t("You are not in any group for this task, so you can only read it.")}
        </Text>
      )}

      <Box mt="sm">
        {hasServerAudio && !localRec && (
          <VoicePlayer
            src={voiceAudioUrl(pageId!, voiceId, scopeKey, serverItem!.updatedAt)}
            durationMs={serverItem!.durationMs}
          />
        )}
        {localRec && (
          <Box>
            <VoicePlayer src={localRec.url} durationMs={localRec.durationMs} />
            {uploading !== null && <Progress value={uploading} size="xs" mt={4} animated />}
            {!useServer && (
              <Text size="xs" c="dimmed" mt={4}>
                {t("Only kept in this browser window. Sign in to hand in recordings.")}
              </Text>
            )}
            {uploadFailed && (
              <Button
                size="xs"
                variant="light"
                mt={6}
                leftSection={<IconRefresh size={14} />}
                onClick={() => upload(localRec)}
              >
                {t("Try uploading again")}
              </Button>
            )}
          </Box>
        )}
        {(canRecord || !useServer) && uploading === null && (
          <Box mt={hasServerAudio || localRec ? "sm" : 0}>
            <VoiceRecorderPanel
              maxSeconds={maxSeconds}
              onRecorded={onRecorded}
              label={hasServerAudio || localRec ? t("Record again") : t("Start recording")}
              hint={attemptHint}
            />
          </Box>
        )}
        {useServer && !canRecord && !locked && !noGroup && (
          <Text size="xs" c="dimmed" mt={6}>
            {t("No attempts left.")}
          </Text>
        )}
      </Box>

      {showFeedback && serverItem && (
        <Box
          className={clsx(
            classes.feedback,
            status === "returned" && classes.feedbackReturned,
            status === "graded" && classes.feedbackGraded,
          )}
        >
          <Group justify="space-between" gap="xs" mb={serverItem.feedback ? 4 : 0}>
            <Text size="sm" fw={600}>
              {status === "returned"
                ? t("Please record your answer again")
                : serverItem.gradedByName
                  ? t("Feedback from {{name}}", { name: serverItem.gradedByName })
                  : t("Feedback")}
            </Text>
            {status === "graded" && serverItem.points !== null && (
              <Badge variant="filled" color="green" tt="none" size="lg">
                {t("{{points}} of {{max}} points", {
                  points: formatFreetextPoints(serverItem.points, locale),
                  max: formatFreetextPoints(serverItem.maxPoints ?? maxPoints, locale),
                })}
              </Badge>
            )}
          </Group>
          {serverItem.feedback && (
            <Text size="sm" className={clozeClasses.preWrap}>
              {serverItem.feedback}
            </Text>
          )}
        </Box>
      )}

      {solutionVisible && (
        <Box mt="sm" data-voice-interactive>
          <Button size="xs" variant="subtle" leftSection={<IconBulb size={14} />} onClick={() => setSolutionOpen((v) => !v)}>
            {solutionOpen ? t("Hide criteria") : t("Show criteria")}
          </Button>
          <Collapse expanded={solutionOpen}>
            <Box className={classes.solution}>
              {canGrade && attrs.solutionMode !== "always" && !(attrs.solutionMode === "afterGrading" && status === "graded") && (
                <Text size="xs" c="dimmed" mb={4}>
                  {attrs.solutionMode === "never"
                    ? t("Only visible to people who can edit this page.")
                    : t("Learners see it after their answer has been graded.")}
                </Text>
              )}
              <Text size="sm" className={clozeClasses.preWrap}>
                {attrs.sampleSolution}
              </Text>
            </Box>
          </Collapse>
        </Box>
      )}

      {useServer && (hasServerAudio || status !== "draft") && !noGroup && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-voice-interactive>
          <Group gap="xs">
            {!locked && hasServerAudio && (
              <Button size="xs" leftSection={<IconSend size={14} />} onClick={submit} loading={busy === "submit"}>
                {status === "returned" ? t("Hand in again") : t("Hand in")}
              </Button>
            )}
            {!locked && hasServerAudio && (
              <Button
                size="xs"
                variant="subtle"
                color="red"
                leftSection={<IconTrash size={14} />}
                onClick={discard}
                loading={busy === "discard"}
              >
                {t("Delete recording")}
              </Button>
            )}
            {status === "submitted" && (
              <Button
                size="xs"
                variant="default"
                leftSection={<IconArrowBackUp size={14} />}
                onClick={withdraw}
                loading={busy === "withdraw"}
              >
                {t("Withdraw submission")}
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {status === "submitted" && serverItem?.submittedAt
              ? t("Submitted {{date}}", { date: dateFmt(serverItem.submittedAt) })
              : status === "graded" && serverItem?.gradedAt
                ? t("Graded {{date}}", { date: dateFmt(serverItem.gradedAt) })
                : hasServerAudio
                  ? mode === "group" && serverItem?.updatedByName
                    ? t("Recorded by {{name}}, not handed in yet", { name: serverItem.updatedByName })
                    : t("Saved, not handed in yet")
                  : ""}
          </Text>
        </Group>
      )}

      {editOpen && (
        <VoiceEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={getClozeGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
      {gradeOpen && pageId && (
        <VoiceGradeModal
          opened={gradeOpen}
          pageId={pageId}
          voiceId={voiceId}
          title={attrs.title}
          onClose={() => {
            setGradeOpen(false);
            queryClient.invalidateQueries({ queryKey: voiceMineKey(pageId) });
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
