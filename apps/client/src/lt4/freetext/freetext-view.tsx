// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Freitext-Aufgabe im Editor. Lernende (auch mit Leserecht) schreiben eine
 * Antwort, die automatisch als Entwurf gespeichert wird, und geben sie ab.
 * Wer die Seite bearbeiten darf, öffnet über das Bewerten-Symbol alle
 * Abgaben, gibt Feedback und vergibt Punkte.
 */
import { useEffect, useMemo, useRef, useState } from "react";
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
  Text,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconBulb,
  IconChecklist,
  IconMessageStar,
  IconPencil,
  IconSend,
  IconWriting,
} from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type FreetextAttributes,
  type FreetextStatus,
  formatFreetextPoints,
  freetextIsLocked,
  freetextMaxPoints,
  freetextWordCount,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getClozeGroups } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import {
  FREETEXT_STATUS_INFO,
  freetextMineKey,
  getMyFreetextAnswers,
  readLocalDraft,
  readLocalGroup,
  saveFreetextAnswer,
  withdrawFreetextAnswer,
  writeLocalDraft,
  writeLocalGroup,
} from "./freetext-service";
import FreetextEditModal from "./freetext-edit-modal";
import FreetextGradeModal from "./freetext-grade-modal";
import PeerReviewSection from "./peer-review-section";
import PeerOverviewModal from "./peer-overview-modal";
import classes from "./freetext.module.css";

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function FreetextView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t, i18n } = useTranslation();
  const attrs = node.attrs as FreetextAttributes;
  const freetextId = attrs.freetextId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();
  const mode = attrs.saveMode === "group" ? "group" : "person";
  const maxPoints = freetextMaxPoints(attrs);
  const locale = i18n.resolvedLanguage || "de-DE";

  const mine = useQuery({
    queryKey: freetextMineKey(pageId || ""),
    queryFn: () => getMyFreetextAnswers(pageId!),
    enabled: serverMode,
    staleTime: mode === "group" ? 5_000 : 30_000,
    refetchInterval: mode === "group" ? 10_000 : 60_000,
    retry: 1,
  });
  const useServer = serverMode && !mine.isError;

  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    const allowed = Array.isArray(attrs.groupIds) ? attrs.groupIds : [];
    return allowed.length ? all.filter((g) => allowed.includes(g.id)) : all;
  }, [mine.data?.groups, attrs.groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(freetextId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;

  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey = mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;
  const localScope = `${freetextId}:${scopeKey}`;

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.freetextId === freetextId && i.scopeKey === scopeKey) ?? null,
    [mine.data, freetextId, scopeKey],
  );
  const status: FreetextStatus = serverItem?.status ?? "draft";
  const locked = useServer && freetextIsLocked(status);

  const [text, setText] = useState<string>(() => readLocalDraft(pageId, localScope) ?? "");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editOpen, setEditOpen] = useState(false);
  const [gradeOpen, setGradeOpen] = useState(false);
  const [peerOpen, setPeerOpen] = useState(false);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  // Antwort vom Server übernehmen (in Gruppen auch später, solange hier niemand tippt)
  useEffect(() => {
    if (!useServer || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && Date.now() - lastEdit.current < 4000) return;
    if (!first && mode !== "group" && !locked && saveState === "saving") return;
    loadedScope.current = scopeKey;
    if (serverItem) {
      setText((prev) => (prev === serverItem.answer ? prev : serverItem.answer));
      writeLocalDraft(pageId, localScope, serverItem.answer);
    } else if (first && mode === "person") {
      // offline Geschriebenes nachträglich hochladen
      const local = readLocalDraft(pageId, localScope);
      if (local) pushToServer(local);
      else setText("");
    } else if (first || mode === "group") {
      setText("");
    }
  }, [mine.data, scopeKey, useServer]);

  useEffect(() => {
    const storage = (editor.storage as any)?.freetext;
    if (storage?.autoOpenId && storage.autoOpenId === freetextId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [freetextId]);

  const canEdit = editor.isEditable;
  const canGrade = useServer && canEdit && !!mine.data?.canEdit;
  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  const readOnly = locked || noGroup;
  const toGrade = canGrade ? mine.data?.toGrade?.[freetextId] ?? 0 : 0;

  async function pushToServer(value: string, submit = false) {
    if (!useServer || !pageId || !freetextId) {
      setSaveState("local");
      return null;
    }
    if (mode === "group" && !activeGroupId) return null;
    setSaveState("saving");
    try {
      const saved = await saveFreetextAnswer({
        pageId,
        freetextId,
        scope: mode,
        groupId: activeGroupId,
        answer: value,
        submit,
      });
      setSaveState("saved");
      queryClient.setQueryData(freetextMineKey(pageId), (old: any) =>
        old
          ? {
              ...old,
              items: [
                ...old.items.filter((i: any) => !(i.freetextId === freetextId && i.scopeKey === scopeKey)),
                saved,
              ],
            }
          : old,
      );
      queryClient.invalidateQueries({ queryKey: ["lt4-freetext-results", pageId, freetextId] });
      return saved;
    } catch (err: any) {
      setSaveState("error");
      if (err?.response?.status === 409) {
        // inzwischen abgegeben (z. B. von jemand anderem in der Gruppe)
        queryClient.invalidateQueries({ queryKey: freetextMineKey(pageId) });
      }
      throw err;
    }
  }

  const debouncedPush = useDebouncedCallback((value: string) => {
    pushToServer(value).catch(() => undefined);
  }, 800);

  function onChange(value: string) {
    if (readOnly) return;
    lastEdit.current = Date.now();
    setText(value);
    writeLocalDraft(pageId, localScope, value);
    debouncedPush(value);
  }

  const words = freetextWordCount(text);
  const minWords = Number(attrs.minWords) || 0;
  const maxWords = Number(attrs.maxWords) || 0;
  const tooShort = minWords > 0 && words < minWords;
  const tooLong = maxWords > 0 && words > maxWords;

  function submit() {
    if (!text.trim() || tooShort || tooLong) return;
    modals.openConfirmModal({
      title: t("Submit answer"),
      children: (
        <Text size="sm">
          {mode === "group"
            ? t("Submit this answer for your group? After that, nobody in the group can change it unless it is returned for revision.")
            : t("Submit your answer? After that, you can no longer change it unless it is returned for revision.")}
        </Text>
      ),
      labels: { confirm: t("Hand in"), cancel: t("Cancel") },
      onConfirm: async () => {
        debouncedPush.cancel?.();
        setBusy(true);
        try {
          await pushToServer(text, true);
          notifications.show({ message: t("Answer submitted") });
        } catch (err: any) {
          notifications.show({
            color: "red",
            message: err?.response?.data?.message || t("Could not submit the answer"),
          });
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function withdraw() {
    if (!pageId) return;
    setBusy(true);
    try {
      await withdrawFreetextAnswer({ pageId, freetextId, scope: mode, groupId: activeGroupId });
      await queryClient.invalidateQueries({ queryKey: freetextMineKey(pageId) });
    } catch {
      notifications.show({ color: "red", message: t("Could not withdraw the submission") });
    } finally {
      setBusy(false);
    }
  }

  const showFeedback =
    useServer && !!serverItem && (status === "graded" || status === "returned" || !!serverItem.feedback);
  const solutionVisible =
    !!attrs.sampleSolution &&
    (canGrade ||
      attrs.solutionMode === "always" ||
      (attrs.solutionMode === "afterGrading" && status === "graded"));
  const dateFmt = (d: string | null) =>
    d ? new Date(d).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : "";

  return (
    <NodeViewWrapper
      className={clsx(clozeClasses.wrapper, selected && canEdit && clozeClasses.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconWriting size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || t("Free text answer")}</Text>
          {maxPoints > 0 && (
            <Text size="sm" c="dimmed">
              {t("{{points}} points", { points: formatFreetextPoints(maxPoints, locale) })}
            </Text>
          )}
        </Group>
        <Group gap={6} wrap="nowrap" data-freetext-interactive>
          {mode === "group" && useServer && eligibleGroups.length > 1 && (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              aria-label={t("Group")}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setGroupId(id);
                writeLocalGroup(freetextId, id);
              }}
            />
          )}
          {mode === "group" && useServer && eligibleGroups.length === 1 && (
            <Badge variant="light" color="teal" tt="none" radius="sm">
              {eligibleGroups[0].name}
            </Badge>
          )}
          {useServer && serverItem && (
            <Badge variant="light" color={FREETEXT_STATUS_INFO[status].color} tt="none" radius="sm">
              {t(FREETEXT_STATUS_INFO[status].label)}
            </Badge>
          )}
          {canGrade && (
            <Tooltip
              label={toGrade ? t("{{count}} answers waiting for feedback", { count: toGrade }) : t("Grade answers")}
              withArrow
            >
              <Indicator
                label={toGrade}
                size={16}
                color="red"
                disabled={!toGrade}
                offset={4}
                inline
              >
                <ActionIcon variant="subtle" color="gray" onClick={() => setGradeOpen(true)} aria-label={t("Grade answers")}>
                  <IconChecklist size={18} />
                </ActionIcon>
              </Indicator>
            </Tooltip>
          )}
          {canGrade && attrs.peerEnabled && (
            <Tooltip label={t("Peer feedback")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setPeerOpen(true)} aria-label={t("Peer feedback")}>
                <IconMessageStar size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip label={t("Edit free text task")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit free text task")}>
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
        <Text size="sm" c="dimmed">
          {canEdit
            ? t("No task yet. Click the pencil to write the question.")
            : t("This task is still empty.")}
        </Text>
      )}

      {noGroup && (
        <Text size="sm" c="orange" mt="sm">
          {t("You are not in any group for this task, so you can only read it.")}
        </Text>
      )}

      <Box mt="sm" data-freetext-interactive>
        {locked ? (
          <div className={classes.submittedText}>{text || "—"}</div>
        ) : (
          <Textarea
            className={classes.answer}
            placeholder={t("Write your answer here ...")}
            aria-label={t("Your answer")}
            value={text}
            onChange={(e) => onChange(e.currentTarget.value)}
            disabled={noGroup}
            autosize
            minRows={4}
            maxRows={20}
          />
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
                ? t("Please revise your answer")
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

      {attrs.peerEnabled && useServer && pageId && freetextId && !noGroup && (
        <PeerReviewSection
          pageId={pageId}
          attrs={attrs}
          scopeKey={scopeKey}
          handedIn={!!serverItem && status !== "draft"}
        />
      )}

      {solutionVisible && (
        <Box mt="sm" data-freetext-interactive>
          <Button
            size="xs"
            variant="subtle"
            leftSection={<IconBulb size={14} />}
            onClick={() => setSolutionOpen((v) => !v)}
          >
            {solutionOpen ? t("Hide sample solution") : t("Show sample solution")}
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

      <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-freetext-interactive>
        <Group gap="xs">
          {useServer && !locked && !noGroup && (
            <Tooltip
              label={
                tooShort
                  ? t("At least {{count}} words", { count: minWords })
                  : tooLong
                    ? t("At most {{count}} words", { count: maxWords })
                    : t("Submit answer")
              }
              withArrow
              disabled={!tooShort && !tooLong}
            >
              <Button
                size="xs"
                leftSection={<IconSend size={14} />}
                onClick={submit}
                loading={busy}
                disabled={!text.trim() || tooShort || tooLong}
              >
                {status === "returned" ? t("Hand in again") : t("Hand in")}
              </Button>
            </Tooltip>
          )}
          {useServer && status === "submitted" && !noGroup && (
            <Button
              size="xs"
              variant="default"
              leftSection={<IconArrowBackUp size={14} />}
              onClick={withdraw}
              loading={busy}
            >
              {t("Withdraw submission")}
            </Button>
          )}
        </Group>
        <Group gap="xs">
          <Text size="xs" c={tooShort || tooLong ? "orange" : "dimmed"}>
            {minWords > 0 || maxWords > 0
              ? minWords > 0 && maxWords > 0
                ? t("{{count}} words ({{min}}–{{max}})", { count: words, min: minWords, max: maxWords })
                : minWords > 0
                  ? t("{{count}} words (at least {{min}})", { count: words, min: minWords })
                  : t("{{count}} words (at most {{max}})", { count: words, max: maxWords })
              : t("{{count}} words", { count: words })}
          </Text>
          <Text size="xs" c="dimmed">
            {status === "submitted" && serverItem?.submittedAt
              ? t("Submitted {{date}}", { date: dateFmt(serverItem.submittedAt) })
              : status === "graded" && serverItem?.gradedAt
                ? t("Graded {{date}}", { date: dateFmt(serverItem.gradedAt) })
                : saveState === "saving"
                  ? t("Saving...")
                  : saveState === "saved"
                    ? t("Draft saved")
                    : saveState === "local" || !useServer
                      ? t("Saved in this browser only")
                      : saveState === "error"
                        ? t("Could not save")
                        : mode === "group" && serverItem?.updatedByName
                          ? t("Last change by {{name}}", { name: serverItem.updatedByName })
                          : ""}
          </Text>
        </Group>
      </Group>

      {editOpen && (
        <FreetextEditModal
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
        <FreetextGradeModal
          opened={gradeOpen}
          pageId={pageId}
          freetextId={freetextId}
          title={attrs.title}
          peerEnabled={!!attrs.peerEnabled}
          onClose={() => {
            setGradeOpen(false);
            queryClient.invalidateQueries({ queryKey: freetextMineKey(pageId) });
          }}
        />
      )}
      {peerOpen && pageId && (
        <PeerOverviewModal
          opened={peerOpen}
          pageId={pageId}
          freetextId={freetextId}
          title={attrs.title}
          onClose={() => {
            setPeerOpen(false);
            queryClient.invalidateQueries({ queryKey: ["lt4-peer-mine", pageId] });
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
