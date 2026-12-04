// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Auswahlfragen (Single/Multiple Choice) im Editor. Alle (auch mit Leserecht)
 * können ankreuzen; gespeichert wird je nach Block pro Person, pro Gruppe, für
 * alle oder gar nicht – über dieselbe Schnittstelle wie der Lückentext
 * (/cloze/*). Wer bearbeiten darf, sieht den Stift und die Ergebnisse.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  NativeSelect,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconChartBar,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconListCheck,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type QuizAttributes,
  type QuizQuestion,
  type QuizSaveMode,
  type QuizSelection,
  decodeQuizSelection,
  encodeQuizSelection,
  isQuizQuestionCorrect,
  normalizeQuizQuestions,
  quizAnswerableQuestions,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import {
  clozeMineKey,
  getClozeGroups,
  getMyClozeAnswers,
  readLocalAnswers,
  readLocalGroup,
  resetClozeAnswers,
  saveClozeAnswers,
  writeLocalAnswers,
  writeLocalGroup,
} from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import QuizQuestions from "./quiz-questions";
import QuizEditModal from "./quiz-edit-modal";
import QuizResultsModal from "./quiz-results-modal";

const MODE_INFO: Record<QuizSaveMode, { label: string; hint: string; color: string }> = {
  person: { label: "Saved per person", hint: "Everyone has their own answers.", color: "blue" },
  all: { label: "Solutions only", hint: "Nothing is saved. Everyone sees the solution right away.", color: "grape" },
  allEdit: { label: "For everyone: editing", hint: "One set of answers that everyone fills in and sees together.", color: "violet" },
  group: { label: "Saved per group", hint: "Each group shares one set of answers.", color: "teal" },
  none: { label: "Not saved", hint: "Answers are cleared when the page is reloaded.", color: "gray" },
};

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function QuizView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as QuizAttributes;
  const quizId = attrs.quizId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();

  const questions = useMemo(
    () => quizAnswerableQuestions(normalizeQuizQuestions(attrs.questions)),
    [attrs.questions],
  );

  const mode: QuizSaveMode = attrs.saveMode || "person";
  // "Nicht speichern – nur Lösungen" (Wert "all"): nichts speichern, alle sehen die Lösung
  const solutionOnly = mode === "all";
  const noSave = mode === "none" || solutionOnly;
  const isAll = mode === "all" || mode === "allEdit";
  const shared = isAll || mode === "group";

  const mine = useQuery({
    queryKey: clozeMineKey(pageId || ""),
    queryFn: () => getMyClozeAnswers(pageId!),
    enabled: serverMode && !noSave,
    staleTime: shared ? 5_000 : 60_000,
    refetchInterval: shared ? 10_000 : false,
    retry: 1,
  });
  const useServer = serverMode && !noSave && !mine.isError;

  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    const allowed = Array.isArray(attrs.groupIds) ? attrs.groupIds : [];
    return allowed.length ? all.filter((g) => allowed.includes(g.id)) : all;
  }, [mine.data?.groups, attrs.groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(quizId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;

  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey =
    isAll ? "all" : mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;
  const localScope = `${quizId}:${scopeKey}`;

  const [selection, setSelection] = useState<QuizSelection>(() =>
    noSave ? {} : decodeQuizSelection(readLocalAnswers(pageId, localScope)),
  );
  const [checked, setChecked] = useState<Record<string, boolean> | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editOpen, setEditOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.clozeId === quizId && i.scopeKey === scopeKey) ?? null,
    [mine.data, quizId, scopeKey],
  );

  // Antworten vom Server übernehmen (gemeinsame auch später, solange hier niemand klickt)
  useEffect(() => {
    if (!useServer || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && (!shared || Date.now() - lastEdit.current < 4000)) return;
    loadedScope.current = scopeKey;
    if (serverItem) {
      const next = decodeQuizSelection(serverItem.answers);
      setSelection((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      writeLocalAnswers(pageId, localScope, serverItem.answers);
    } else if (first && mode === "person" && readLocalAnswers(pageId, localScope)?.length) {
      // offline Angekreuztes nachträglich hochladen
      pushToServer(readLocalAnswers(pageId, localScope) || []);
    } else if (first || shared) {
      setSelection(
        first && mode === "person" ? decodeQuizSelection(readLocalAnswers(pageId, localScope)) : {},
      );
    }
  }, [mine.data, scopeKey, useServer]);

  useEffect(() => {
    setChecked(null);
    setShowSolution(false);
    if (noSave) setSelection({});
  }, [mode]);

  useEffect(() => {
    const storage = (editor.storage as any)?.quiz;
    if (storage?.autoOpenId && storage.autoOpenId === quizId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [quizId]);

  const canEdit = editor.isEditable;
  const canViewResults = useServer && canEdit && !!mine.data?.canEdit;
  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  const readOnly = solutionOnly || noGroup;
  // "Für alle: Lösungen": wer nur liest, sieht die Lösung gleich (ohne anzukreuzen)
  const autoSolution = solutionOnly;
  const solutionVisible = showSolution || autoSolution;

  async function pushToServer(values: string[], isCheck = false) {
    if (noSave) return;
    if (!useServer || !pageId || !quizId) {
      setSaveState("local");
      return;
    }
    if (mode === "group" && !activeGroupId) return;
    setSaveState("saving");
    try {
      await saveClozeAnswers({
        pageId,
        clozeId: quizId,
        scope: mode === "group" ? "group" : isAll ? "all" : "person",
        groupId: activeGroupId,
        answers: values,
        checked: isCheck,
      });
      setSaveState("saved");
      queryClient.invalidateQueries({ queryKey: ["lt4-cloze-results", pageId, quizId] });
      if (shared) queryClient.invalidateQueries({ queryKey: clozeMineKey(pageId) });
    } catch {
      setSaveState("error");
    }
  }

  const debouncedPush = useDebouncedCallback((values: string[]) => pushToServer(values), 500);

  function toggle(q: QuizQuestion, optionId: string) {
    if (readOnly) return;
    lastEdit.current = Date.now();
    const current = selection[q.id] ?? [];
    const nextIds = q.multiple
      ? current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
      : [optionId];
    const next = { ...selection, [q.id]: nextIds };
    if (!nextIds.length) delete next[q.id];
    setSelection(next);
    const encoded = encodeQuizSelection(next);
    if (!noSave) writeLocalAnswers(pageId, localScope, encoded);
    if (checked && q.id in checked) {
      const c = { ...checked };
      delete c[q.id];
      setChecked(c);
    }
    debouncedPush(encoded);
  }

  function check() {
    const results: Record<string, boolean> = {};
    for (const q of questions) results[q.id] = isQuizQuestionCorrect(q, selection[q.id]);
    setChecked(results);
    if (readOnly || noSave) return;
    debouncedPush.cancel?.();
    pushToServer(encodeQuizSelection(selection), true);
  }

  function clear() {
    const doClear = async () => {
      lastEdit.current = Date.now();
      setSelection({});
      setChecked(null);
      setShowSolution(false);
      writeLocalAnswers(pageId, localScope, null);
      debouncedPush.cancel?.();
      if (useServer && pageId && !readOnly) {
        try {
          await resetClozeAnswers({
            pageId,
            clozeId: quizId,
            scope: mode === "group" ? "group" : isAll ? "all" : "person",
            groupId: activeGroupId,
          });
          setSaveState("idle");
          if (shared) queryClient.invalidateQueries({ queryKey: clozeMineKey(pageId) });
        } catch {
          setSaveState("error");
        }
      }
    };
    if (!Object.keys(selection).length) return doClear();
    modals.openConfirmModal({
      title: t("Delete answer"),
      children: (
        <Text size="sm">
          {shared
            ? t("Remove all ticks in these questions? This also clears them for everyone sharing these answers.")
            : t("Remove all your ticks in these questions?")}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: doClear,
    });
  }

  const checkedCount = checked ? Object.keys(checked).length : 0;
  const correctCount = checked ? Object.values(checked).filter(Boolean).length : 0;

  return (
    <NodeViewWrapper
      className={clsx(clozeClasses.wrapper, selected && canEdit && clozeClasses.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconListCheck size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || t("Choice questions")}</Text>
          {questions.length > 0 && (
            <Text size="sm" c="dimmed">
              {t("{{count}} questions", { count: questions.length })}
            </Text>
          )}
        </Group>
        <Group gap={6} wrap="nowrap" data-quiz-interactive>
          {mode === "group" && useServer && eligibleGroups.length > 1 && (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              aria-label={t("Group")}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setGroupId(id);
                writeLocalGroup(quizId, id);
              }}
            />
          )}
          {mode === "group" && useServer && eligibleGroups.length === 1 && (
            <Badge variant="light" color="teal" tt="none" radius="sm">
              {eligibleGroups[0].name}
            </Badge>
          )}
          <Tooltip label={t(MODE_INFO[mode].hint)} withArrow>
            <Badge variant="dot" color={MODE_INFO[mode].color} tt="none" radius="sm" className={clozeClasses.modeBadge}>
              {t(MODE_INFO[mode].label)}
            </Badge>
          </Tooltip>
          {canViewResults && (
            <Tooltip label={t("Results")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setResultsOpen(true)} aria-label={t("Results")}>
                <IconChartBar size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip label={t("Edit choice questions")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit choice questions")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {attrs.instruction && (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>
            {attrs.instruction}
          </Text>
        </Box>
      )}

      {noGroup && (
        <Text size="sm" c="orange" mt="sm">
          {t("You are not in any group for these questions, so you can only read them.")}
        </Text>
      )}
      {readOnly && !noGroup && (
        <Text size="sm" c="dimmed" mt="sm">
          {autoSolution
            ? t("This is the solution: correct answers are green, wrong ones red.")
            : t("Only people who can edit this page fill in these shared answers.")}
        </Text>
      )}

      {questions.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">
          {canEdit
            ? t("No questions yet. Click the pencil to add questions and answers.")
            : t("These choice questions are still empty.")}
        </Text>
      ) : (
        <QuizQuestions
          quizId={quizId}
          questions={questions}
          selection={selection}
          checked={checked}
          showSolution={solutionVisible}
          shuffle={!!attrs.shuffle}
          readOnly={readOnly}
          onToggle={toggle}
        />
      )}

      {questions.length > 0 && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-quiz-interactive>
          <Group gap="xs">
            {attrs.allowCheck && !autoSolution && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={check}>
                {t("Check")}
              </Button>
            )}
            {attrs.allowSolution && !autoSolution && (
              <Button
                size="xs"
                variant="default"
                leftSection={showSolution ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                onClick={() => setShowSolution((v) => !v)}
              >
                {showSolution ? t("Hide solution") : t("Show solution")}
              </Button>
            )}
            {!readOnly && (
              <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={clear}>
                {t("Delete answer")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {checked && checkedCount > 0 && (
              <Badge
                variant="light"
                color={correctCount === questions.length ? "green" : correctCount === 0 ? "red" : "yellow"}
                tt="none"
              >
                {t("{{correct}} of {{total}} correct", { correct: correctCount, total: questions.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {saveState === "saving" && t("Saving...")}
              {saveState === "saved" && t("Saved")}
              {saveState === "local" && t("Saved in this browser only")}
              {saveState === "error" && t("Could not save")}
              {saveState === "idle" && shared && serverItem?.updatedByName &&
                t("Last change by {{name}}", { name: serverItem.updatedByName })}
              {mode === "none" && t("Answers are not saved")}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <QuizEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={getClozeGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setChecked(null);
            setEditOpen(false);
          }}
        />
      )}
      {resultsOpen && pageId && (
        <QuizResultsModal
          opened={resultsOpen}
          pageId={pageId}
          quizId={quizId}
          title={attrs.title}
          onClose={() => setResultsOpen(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
