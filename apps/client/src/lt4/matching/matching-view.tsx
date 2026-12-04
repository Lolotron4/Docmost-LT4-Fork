// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zuordnungs- und Reihenfolge-Aufgaben im Editor. Alle (auch mit Leserecht)
 * können Karten ziehen; gespeichert wird je nach Block pro Person, pro Gruppe,
 * für alle oder gar nicht – über dieselbe Schnittstelle wie der Lückentext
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
  IconArrowsSort,
  IconChartBar,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLayoutColumns,
  IconPencil,
  IconPuzzle,
  IconTrash,
} from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type MatchingAnswer,
  type MatchingAttributes,
  type MatchingSaveMode,
  decodeMatchingAnswer,
  matchingSolutionAnswer,
  encodeMatchingAnswer,
  matchingTask,
  scoreMatching,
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
import MatchingBoard from "./matching-board";
import MatchingEditModal from "./matching-edit-modal";
import MatchingResultsModal from "./matching-results-modal";

const MODE_INFO: Record<MatchingSaveMode, { label: string; hint: string; color: string }> = {
  person: { label: "Saved per person", hint: "Everyone has their own answers.", color: "blue" },
  all: { label: "Solutions only", hint: "Nothing is saved. Everyone sees the solution right away.", color: "grape" },
  allEdit: { label: "For everyone: editing", hint: "One set of answers that everyone fills in and sees together.", color: "violet" },
  group: { label: "Saved per group", hint: "Each group shares one set of answers.", color: "teal" },
  none: { label: "Not saved", hint: "Answers are cleared when the page is reloaded.", color: "gray" },
};

export const MATCHING_KIND_INFO = {
  pairs: { label: "Match pairs", icon: IconPuzzle },
  categories: { label: "Sort into groups", icon: IconLayoutColumns },
  order: { label: "Put in order", icon: IconArrowsSort },
} as const;

const EMPTY: MatchingAnswer = { placed: {}, order: [] };

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function MatchingView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as MatchingAttributes;
  const blockId = attrs.matchingId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();

  const task = useMemo(
    () => matchingTask(attrs),
    [attrs.kind, attrs.targets, attrs.items],
  );
  const kindInfo = MATCHING_KIND_INFO[task.kind];

  const mode: MatchingSaveMode = attrs.saveMode || "person";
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
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(blockId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;

  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey =
    isAll ? "all" : mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;
  const localScope = `${blockId}:${scopeKey}`;

  const [raw, setRaw] = useState<string[]>(() =>
    noSave ? [] : readLocalAnswers(pageId, localScope) ?? [],
  );
  const answer = useMemo(() => decodeMatchingAnswer(task, raw), [task, raw]);
  const [checked, setChecked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editOpen, setEditOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.clozeId === blockId && i.scopeKey === scopeKey) ?? null,
    [mine.data, blockId, scopeKey],
  );

  // Antworten vom Server übernehmen (gemeinsame auch später, solange hier niemand zieht)
  useEffect(() => {
    if (!useServer || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && (!shared || Date.now() - lastEdit.current < 4000)) return;
    loadedScope.current = scopeKey;
    if (serverItem) {
      const next = serverItem.answers;
      setRaw((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      writeLocalAnswers(pageId, localScope, next);
    } else if (first && mode === "person" && readLocalAnswers(pageId, localScope)?.length) {
      // offline Gelegtes nachträglich hochladen
      pushToServer(readLocalAnswers(pageId, localScope) || []);
    } else if (first || shared) {
      setRaw(first && mode === "person" ? readLocalAnswers(pageId, localScope) ?? [] : []);
    }
  }, [mine.data, scopeKey, useServer]);

  useEffect(() => {
    setChecked(false);
    setShowSolution(false);
    if (noSave) setRaw([]);
  }, [mode]);

  useEffect(() => {
    const storage = (editor.storage as any)?.matching;
    if (storage?.autoOpenId && storage.autoOpenId === blockId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [blockId]);

  const canEdit = editor.isEditable;
  const canViewResults = useServer && canEdit && !!mine.data?.canEdit;
  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  const readOnly = solutionOnly || noGroup;

  async function pushToServer(values: string[], isCheck = false) {
    if (noSave) return;
    if (!useServer || !pageId || !blockId) {
      setSaveState("local");
      return;
    }
    if (mode === "group" && !activeGroupId) return;
    setSaveState("saving");
    try {
      await saveClozeAnswers({
        pageId,
        clozeId: blockId,
        scope: mode === "group" ? "group" : isAll ? "all" : "person",
        groupId: activeGroupId,
        answers: values,
        checked: isCheck,
      });
      setSaveState("saved");
      queryClient.invalidateQueries({ queryKey: ["lt4-cloze-results", pageId, blockId] });
      if (shared) queryClient.invalidateQueries({ queryKey: clozeMineKey(pageId) });
    } catch {
      setSaveState("error");
    }
  }

  const debouncedPush = useDebouncedCallback((values: string[]) => pushToServer(values), 500);

  function change(next: MatchingAnswer) {
    if (readOnly) return;
    lastEdit.current = Date.now();
    const encoded = encodeMatchingAnswer(task, next);
    setRaw(encoded);
    setChecked(false);
    if (!noSave) writeLocalAnswers(pageId, localScope, encoded);
    debouncedPush(encoded);
  }

  const score = useMemo(() => scoreMatching(task, answer), [task, answer]);

  function check() {
    setChecked(true);
    if (readOnly || noSave) return;
    debouncedPush.cancel?.();
    pushToServer(encodeMatchingAnswer(task, answer), true);
  }

  function clear() {
    const doClear = async () => {
      lastEdit.current = Date.now();
      setRaw([]);
      setChecked(false);
      setShowSolution(false);
      writeLocalAnswers(pageId, localScope, null);
      debouncedPush.cancel?.();
      if (useServer && pageId && !readOnly) {
        try {
          await resetClozeAnswers({
            pageId,
            clozeId: blockId,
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
    if (!raw.length) return doClear();
    modals.openConfirmModal({
      title: t("Start over"),
      children: (
        <Text size="sm">
          {shared
            ? t("Put all cards back? This also resets them for everyone sharing these answers.")
            : t("Put all cards back to the start?")}
        </Text>
      ),
      labels: { confirm: t("Start over"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: doClear,
    });
  }

  const empty = task.kind === "order" ? task.items.length < 2 : !task.targets.length || !task.items.length;
  const KindIcon = kindInfo.icon;

  return (
    <NodeViewWrapper
      className={clsx(clozeClasses.wrapper, selected && canEdit && clozeClasses.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <KindIcon size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || t(kindInfo.label)}</Text>
        </Group>
        <Group gap={6} wrap="nowrap" data-matching-interactive>
          {mode === "group" && useServer && eligibleGroups.length > 1 && (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              aria-label={t("Group")}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setGroupId(id);
                writeLocalGroup(blockId, id);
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
            <Tooltip label={t("Edit matching task")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit matching task")}>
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
          {t("You are not in any group for this task, so you can only look at it.")}
        </Text>
      )}
      {readOnly && !noGroup && (
        <Text size="sm" c="dimmed" mt="sm">
          {solutionOnly
            ? t("This is the solution: every card is already in the right place.")
            : t("Only people who can edit this page fill in these shared answers.")}
        </Text>
      )}

      {empty ? (
        <Text size="sm" c="dimmed" mt="sm">
          {canEdit
            ? t("No cards yet. Click the pencil to add terms and cards.")
            : t("This task is still empty.")}
        </Text>
      ) : (
        <MatchingBoard
          blockId={blockId}
          task={task}
          answer={solutionOnly ? matchingSolutionAnswer(task) : answer}
          onChange={change}
          checked={checked || solutionOnly}
          showSolution={showSolution}
          readOnly={readOnly}
        />
      )}

      {!empty && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-matching-interactive>
          <Group gap="xs">
            {attrs.allowCheck && !solutionOnly && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={check}>
                {t("Check")}
              </Button>
            )}
            {attrs.allowSolution && !solutionOnly && (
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
                {t("Start over")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {checked && (
              <Badge
                variant="light"
                color={score.correct === score.total ? "green" : score.correct === 0 ? "red" : "yellow"}
                tt="none"
              >
                {t("{{correct}} of {{total}} correct", { correct: score.correct, total: score.total })}
              </Badge>
            )}
            {checked && score.wrongDistractors > 0 && (
              <Text size="xs" c="red">
                {t("{{count}} card that belongs nowhere was placed", { count: score.wrongDistractors })}
              </Text>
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
        <MatchingEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={getClozeGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setChecked(false);
            setEditOpen(false);
          }}
        />
      )}
      {resultsOpen && pageId && (
        <MatchingResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={blockId}
          title={attrs.title}
          onClose={() => setResultsOpen(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
