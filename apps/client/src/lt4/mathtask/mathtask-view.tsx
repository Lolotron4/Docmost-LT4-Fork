// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenaufgaben im Seiten-Editor (Web). Die Antworten laufen über dieselbe
 * Schnittstelle wie Lückentext und Auswahlfragen (/cloze/*), inkl.
 * Notenübersicht. Die Zufallszahlen hängen am Speicherschlüssel und werden
 * auf dem Server zum Bewerten nachgerechnet.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import { ActionIcon, Badge, NativeSelect, Text, Tooltip } from "@mantine/core";
import { IconChartBar } from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type MathAnswers,
  type MathTaskAttributes,
  type MathTaskSaveMode,
  decodeMathAnswers,
  encodeMathAnswers,
  normalizeMathSaveMode,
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
import MathTaskBlock, { type MathTaskApi } from "./mathtask-block";
import MathTaskResultsModal from "./mathtask-results-modal";

const MODE_INFO: Record<MathTaskSaveMode, { label: string; hint: string; color: string }> = {
  person: { label: "Saved per person", hint: "Everyone has their own answers.", color: "blue" },
  all: { label: "Solutions only", hint: "Nothing is saved. Everyone sees the solution right away.", color: "grape" },
  allEdit: { label: "For everyone: editing", hint: "One set of answers that everyone fills in and sees together.", color: "violet" },
  group: { label: "Saved per group", hint: "Each group shares one set of answers.", color: "teal" },
  none: { label: "Not saved", hint: "Answers are cleared when the page is reloaded.", color: "gray" },
};

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function MathTaskView(props: NodeViewProps) {
  const { editor, node } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as MathTaskAttributes;
  const blockId = attrs.mathTaskId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();

  const canControl = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });

  const taskMode = true;
  const mode = normalizeMathSaveMode(attrs.saveMode);
  const groupIds = Array.isArray(attrs.groupIds) ? attrs.groupIds : [];
  const solutionOnly = mode === "all";
  const noSave = mode === "none" || solutionOnly;
  const isAll = mode === "all" || mode === "allEdit";
  const shared = isAll || mode === "group";

  const mine = useQuery({
    queryKey: clozeMineKey(pageId || ""),
    queryFn: () => getMyClozeAnswers(pageId!),
    enabled: serverMode && !noSave && taskMode,
    staleTime: shared ? 5_000 : 60_000,
    refetchInterval: shared ? 10_000 : false,
    retry: 1,
  });
  const useServer = serverMode && !noSave && taskMode && !mine.isError;

  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    return groupIds.length ? all.filter((g) => groupIds.includes(g.id)) : all;
  }, [mine.data?.groups, groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(blockId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;

  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey = isAll ? "all" : mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;
  const localScope = `${blockId}:${scopeKey}`;

  const [answers, setAnswers] = useState<MathAnswers>(() =>
    noSave ? EMPTY : decodeMathAnswers(readLocalAnswers(pageId, localScope) ?? []),
  );
  const [checked, setChecked] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [resultsOpen, setResultsOpen] = useState(false);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.clozeId === blockId && i.scopeKey === scopeKey) ?? null,
    [mine.data, blockId, scopeKey],
  );

  // Antworten vom Server übernehmen (gemeinsame auch später, solange hier niemand tippt)
  useEffect(() => {
    if (!useServer || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && (!shared || Date.now() - lastEdit.current < 4000)) return;
    loadedScope.current = scopeKey;
    if (serverItem) {
      const next = decodeMathAnswers(serverItem.answers);
      setAnswers((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      writeLocalAnswers(pageId, localScope, serverItem.answers);
    } else if (first && mode === "person" && readLocalAnswers(pageId, localScope)?.length) {
      pushToServer(readLocalAnswers(pageId, localScope) || []);
    } else if (first || shared) {
      setAnswers(first && mode === "person" ? decodeMathAnswers(readLocalAnswers(pageId, localScope) ?? []) : EMPTY);
    }
  }, [mine.data, scopeKey, useServer]);

  useEffect(() => {
    setChecked(false);
    if (noSave) setAnswers(EMPTY);
  }, [mode]);

  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  const readOnly = solutionOnly || noGroup;
  const canViewResults = useServer && !!mine.data?.canEdit;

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

  const debouncedPush = useDebouncedCallback((values: string[]) => pushToServer(values), 800);

  const update = (next: MathAnswers, isCheck = false) => {
    lastEdit.current = Date.now();
    setAnswers(next);
    const encoded = encodeMathAnswers(next);
    if (!noSave) writeLocalAnswers(pageId, localScope, encoded);
    if (isCheck) {
      debouncedPush.cancel?.();
      pushToServer(encoded, true);
    } else debouncedPush(encoded);
  };

  const api: MathTaskApi = {
    answers,
    seedScope: scopeKey,
    checked,
    readOnly,
    solutionOnly,
    setAnswer: (key, value) => {
      if (readOnly) return;
      setChecked(false);
      update({ ...answers, values: { ...answers.values, [key]: value } });
    },
    check: () => {
      setChecked(true);
      if (readOnly || noSave) return;
      debouncedPush.cancel?.();
      pushToServer(encodeMathAnswers(answers), true);
    },
    newNumbers: () => {
      if (readOnly) return;
      const doIt = () => {
        setChecked(false);
        update({ variant: answers.variant + 1, values: {} }, true);
      };
      if (!Object.values(answers.values).some((v) => v.trim())) return doIt();
      modals.openConfirmModal({
        title: t("New numbers"),
        children: (
          <Text size="sm">
            {shared
              ? t("Get new numbers? The entered answers are deleted, also for everyone sharing them.")
              : t("Get new numbers? The entered answers are deleted.")}
          </Text>
        ),
        labels: { confirm: t("New numbers"), cancel: t("Cancel") },
        onConfirm: doIt,
      });
    },
    clear: () => {
      const doClear = async () => {
        lastEdit.current = Date.now();
        // Variante behalten, damit die Zahlen gleich bleiben
        const next = { variant: answers.variant, values: {} };
        setAnswers(next);
        setChecked(false);
        debouncedPush.cancel?.();
        if (next.variant) {
          if (!noSave) writeLocalAnswers(pageId, localScope, encodeMathAnswers(next));
          pushToServer(encodeMathAnswers(next));
          return;
        }
        writeLocalAnswers(pageId, localScope, null);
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
      modals.openConfirmModal({
        title: t("Start over"),
        children: (
          <Text size="sm">
            {shared
              ? t("Delete all entered results? This also resets them for everyone sharing these answers.")
              : t("Delete all entered results?")}
          </Text>
        ),
        labels: { confirm: t("Start over"), cancel: t("Cancel") },
        confirmProps: { color: "red" },
        onConfirm: doClear,
      });
    },
    notice: noGroup ? (
      <Text size="sm" c="orange" mb="sm">
        {t("You are not in any group for this task, so you can only look at it.")}
      </Text>
    ) : undefined,
    headerExtras: (
      <>
        {mode === "group" && useServer && eligibleGroups.length > 1 && (
          <NativeSelect
            size="xs"
            mr={4}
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
          <Badge variant="light" color="teal" tt="none" radius="sm" mr={4}>
            {eligibleGroups[0].name}
          </Badge>
        )}
        <Tooltip label={t(MODE_INFO[mode].hint)} withArrow>
          <Badge variant="dot" color={MODE_INFO[mode].color} tt="none" radius="sm" mr={4} className={clozeClasses.modeBadge}>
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
      </>
    ),
    status: (
      <>
        {saveState === "saving" && t("Saving...")}
        {saveState === "saved" && t("Saved")}
        {saveState === "local" && t("Saved in this browser only")}
        {saveState === "error" && t("Could not save")}
        {saveState === "idle" && shared && serverItem?.updatedByName &&
          t("Last change by {{name}}", { name: serverItem.updatedByName })}
        {mode === "none" && t("Answers are not saved")}
      </>
    ),
  };

  return (
    <>
      <MathTaskBlock {...props} canControl={!!canControl} task={api} loadGroups={getClozeGroups} />
      {resultsOpen && pageId && (
        <MathTaskResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={blockId}
          attrs={attrs}
          onClose={() => setResultsOpen(false)}
        />
      )}
    </>
  );
}

const EMPTY: MathAnswers = { variant: 0, values: {} };
