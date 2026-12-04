// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lückentext im Editor. Alle (auch mit Leserecht) können die Lücken ausfüllen;
 * die Antworten gehören der Person und werden auf dem Server gespeichert
 * (ohne Anmeldung nur im Browser). Wer bearbeiten darf, sieht den Stift
 * (Aufgabe ändern) und die Ergebnisse aller.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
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
  IconForms,
  IconPencil,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type ClozeAttributes,
  type ClozeSaveMode,
  clozeGaps,
  clozeWordBank,
  isClozeAnswerCorrect,
  normalizeClozeAnswer,
  parseCloze,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import {
  clozeMineKey,
  getMyClozeAnswers,
  readLocalAnswers,
  readLocalGroup,
  writeLocalGroup,
  resetClozeAnswers,
  saveClozeAnswers,
  writeLocalAnswers,
} from "./cloze-service";
import ClozeEditModal from "./cloze-edit-modal";
import ClozeResultsModal from "./cloze-results-modal";
import classes from "./cloze.module.css";

const MODE_INFO: Record<ClozeSaveMode, { label: string; hint: string; color: string }> = {
  person: { label: "Saved per person", hint: "Everyone has their own answers.", color: "blue" },
  all: { label: "Solutions only", hint: "Nothing is saved. Everyone sees the solution right away.", color: "grape" },
  allEdit: { label: "For everyone: editing", hint: "One set of answers that everyone fills in and sees together.", color: "violet" },
  group: { label: "Saved per group", hint: "Each group shares one set of answers.", color: "teal" },
  none: { label: "Not saved", hint: "Answers are cleared when the page is reloaded.", color: "gray" },
};

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function ClozeView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as ClozeAttributes;
  const clozeId = attrs.clozeId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id;
  const queryClient = useQueryClient();

  const segments = useMemo(() => parseCloze(attrs.text), [attrs.text]);
  const gaps = useMemo(() => clozeGaps(attrs.text), [attrs.text]);
  const words = useMemo(
    () => clozeWordBank(attrs.text, attrs.extraWords, clozeId),
    [attrs.text, attrs.extraWords, clozeId],
  );
  const inputWidth = useMemo(() => {
    const longest = Math.max(8, ...words.map((w) => w.length), ...gaps.flatMap((g) => g.answers.map((a) => a.length)));
    return Math.min(32, longest + 3);
  }, [words, gaps]);

  const mode: ClozeSaveMode = attrs.saveMode || "person";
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
    // gemeinsame Antworten (Gruppe/alle) regelmäßig nachladen
    refetchInterval: shared ? 10_000 : false,
    retry: 1,
  });
  const useServer = serverMode && !noSave && !mine.isError;

  // Gruppen, die für diesen Block in Frage kommen
  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    const allowed = Array.isArray(attrs.groupIds) ? attrs.groupIds : [];
    return allowed.length ? all.filter((g) => allowed.includes(g.id)) : all;
  }, [mine.data?.groups, attrs.groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(clozeId));
  const activeGroupId =
    mode === "group" && useServer
      ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null
      : null;

  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey =
    isAll ? "all" : mode === "group" ? `g:${activeGroupId ?? "local"}` : `u:${userId}`;
  const localScope = `${clozeId}:${scopeKey}`;

  const [answers, setAnswers] = useState<string[]>(() =>
    noSave ? [] : readLocalAnswers(pageId, localScope) ?? [],
  );
  const [checked, setChecked] = useState<boolean[] | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editOpen, setEditOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  const serverItem = useMemo(
    () => mine.data?.items.find((i) => i.clozeId === clozeId && i.scopeKey === scopeKey) ?? null,
    [mine.data, clozeId, scopeKey],
  );

  // Antworten vom Server übernehmen. Beim ersten Laden immer; bei gemeinsamen
  // Antworten auch später, solange hier gerade niemand tippt.
  useEffect(() => {
    if (!useServer || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && (!shared || Date.now() - lastEdit.current < 4000)) return;
    loadedScope.current = scopeKey;
    if (serverItem) {
      setAnswers((prev) =>
        JSON.stringify(prev) === JSON.stringify(serverItem.answers) ? prev : serverItem.answers,
      );
      writeLocalAnswers(pageId, localScope, serverItem.answers);
    } else if (first && mode === "person" && readLocalAnswers(pageId, localScope)?.some(Boolean)) {
      // offline Getipptes nachträglich hochladen
      pushToServer(readLocalAnswers(pageId, localScope) || []);
    } else if (first || shared) {
      setAnswers(first && mode === "person" ? readLocalAnswers(pageId, localScope) ?? [] : []);
    }
  }, [mine.data, scopeKey, useServer]);

  // Modus gewechselt: Anzeige zurücksetzen
  useEffect(() => {
    setChecked(null);
    setShowSolution(false);
    if (noSave) setAnswers([]);
  }, [mode]);

  // Nach dem Einfügen per /-Befehl direkt den Bearbeiten-Dialog öffnen
  useEffect(() => {
    const storage = (editor.storage as any)?.cloze;
    if (storage?.autoOpenId && storage.autoOpenId === clozeId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [clozeId]);

  const canEdit = editor.isEditable;
  const canViewResults = useServer && canEdit && !!mine.data?.canEdit;
  const noGroup = mode === "group" && useServer && !!mine.data && eligibleGroups.length === 0;
  // "Für alle": nur wer die Seite bearbeiten darf, trägt ein; alle anderen lesen mit
  const readOnly = solutionOnly || noGroup;
  // "Für alle: Lösungen": wer nur liest, sieht die Lösung gleich in den Lücken
  const autoSolution = solutionOnly;

  async function pushToServer(values: string[], isCheck = false) {
    if (noSave) return;
    if (!useServer || !pageId || !clozeId) {
      setSaveState("local");
      return;
    }
    if (mode === "group" && !activeGroupId) return;
    setSaveState("saving");
    try {
      await saveClozeAnswers({
        pageId,
        clozeId,
        scope: mode === "group" ? "group" : isAll ? "all" : "person",
        groupId: activeGroupId,
        answers: values,
        checked: isCheck,
      });
      setSaveState("saved");
      queryClient.invalidateQueries({ queryKey: ["lt4-cloze-results", pageId, clozeId] });
      if (shared) queryClient.invalidateQueries({ queryKey: clozeMineKey(pageId) });
    } catch {
      setSaveState("error");
    }
  }

  const debouncedPush = useDebouncedCallback((values: string[]) => pushToServer(values), 700);

  function setAnswer(index: number, value: string) {
    if (readOnly) return;
    lastEdit.current = Date.now();
    const next = [...answers];
    while (next.length <= index) next.push("");
    next[index] = value;
    setAnswers(next);
    if (!noSave) writeLocalAnswers(pageId, localScope, next);
    if (checked) {
      const c = [...checked];
      c[index] = undefined as any;
      setChecked(c);
    }
    debouncedPush(next);
  }

  function check() {
    const results = gaps.map((g) =>
      isClozeAnswerCorrect(answers[g.index], g.answers, attrs.caseSensitive),
    );
    setChecked(results);
    if (readOnly || noSave) return;
    debouncedPush.cancel?.();
    pushToServer(answers, true);
  }

  function clear() {
    const doClear = async () => {
      lastEdit.current = Date.now();
      setAnswers([]);
      setChecked(null);
      setShowSolution(false);
      writeLocalAnswers(pageId, localScope, null);
      debouncedPush.cancel?.();
      if (useServer && pageId && !readOnly) {
        try {
          await resetClozeAnswers({
            pageId,
            clozeId,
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
    if (!answers.some((a) => a?.trim())) return doClear();
    modals.openConfirmModal({
      title: t("Delete answer"),
      children: (
        <Text size="sm">
          {shared
            ? t("Remove all entries in this cloze text? This also clears them for everyone sharing these answers.")
            : t("Remove all your entries in this cloze text?")}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: doClear,
    });
  }

  const correctCount = checked ? checked.filter(Boolean).length : 0;
  const usedWords = useMemo(() => {
    const set = new Set(answers.filter(Boolean).map((a) => normalizeClozeAnswer(a, attrs.caseSensitive)));
    return set;
  }, [answers, attrs.caseSensitive]);

  const renderText = (value: string, key: string) =>
    value.split("\n").map((line, i, arr) => (
      <Fragment key={`${key}-${i}`}>
        {line}
        {i < arr.length - 1 && <br />}
      </Fragment>
    ));

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && canEdit && classes.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap">
          <IconForms size={18} className={classes.headerIcon} />
          <Text fw={600}>{attrs.title || t("Cloze text")}</Text>
          {gaps.length > 0 && (
            <Text size="sm" c="dimmed">
              {t("{{count}} gaps", { count: gaps.length })}
            </Text>
          )}
        </Group>
        <Group gap={6} wrap="nowrap" data-cloze-interactive>
          {mode === "group" && useServer && eligibleGroups.length > 1 && (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              aria-label={t("Group")}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setGroupId(id);
                writeLocalGroup(clozeId, id);
              }}
            />
          )}
          {mode === "group" && useServer && eligibleGroups.length === 1 && (
            <Badge variant="light" color="teal" tt="none" radius="sm">
              {eligibleGroups[0].name}
            </Badge>
          )}
          <Tooltip label={t(MODE_INFO[mode].hint)} withArrow>
            <Badge variant="dot" color={MODE_INFO[mode].color} tt="none" radius="sm" className={classes.modeBadge}>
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
            <Tooltip label={t("Edit cloze text")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit cloze text")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {(attrs.instruction || (attrs.showWordBank && words.length > 0)) && (
        <Box className={classes.instruction}>
          <Text fw={600} size="sm" mb={4}>
            {t("Instruction")}
          </Text>
          {attrs.instruction && (
            <Text size="sm" className={classes.preWrap}>
              {attrs.instruction}
            </Text>
          )}
          {attrs.showWordBank && words.length > 0 && (
            <Group gap={6} mt={8}>
              {words.map((w) => (
                <Badge
                  key={w}
                  variant="light"
                  color="gray"
                  radius="sm"
                  tt="none"
                  className={clsx(
                    classes.word,
                    usedWords.has(normalizeClozeAnswer(w, attrs.caseSensitive)) && classes.wordUsed,
                  )}
                >
                  {w}
                </Badge>
              ))}
            </Group>
          )}
        </Box>
      )}

      {noGroup && (
        <Text size="sm" c="orange" mt="sm">
          {t("You are not in any group for this cloze text, so you can only read it.")}
        </Text>
      )}
      {readOnly && !noGroup && (
        <Text size="sm" c="dimmed" mt="sm">
          {autoSolution
            ? t("This is the solution: the gaps already show the correct answers.")
            : t("Only people who can edit this page fill in these shared answers.")}
        </Text>
      )}

      {gaps.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">
          {canEdit
            ? t("No gaps yet. Click the pencil and put words in square brackets, e.g. [word].")
            : t("This cloze text has no gaps yet.")}
        </Text>
      ) : (
        <>
          <Text fw={600} size="sm" mt="md">
            {autoSolution ? t("Solution") : t("Answer")}
          </Text>
          {!autoSolution && (
            <Text size="xs" c="dimmed" mb={6}>
              {t("This text has {{count}} gaps. Read the surrounding text first, then fill in the answers.", {
                count: gaps.length,
              })}
            </Text>
          )}
          <div className={classes.text}>
            {segments.map((s, idx) => {
              if (s.type === "text") return <Fragment key={idx}>{renderText(s.value, `t${idx}`)}</Fragment>;
              const given = answers[s.index] ?? "";
              // Lösungsmodus: eigene richtige Variante behalten, sonst die Lösung zeigen
              const value =
                autoSolution && !isClozeAnswerCorrect(given, s.answers, attrs.caseSensitive)
                  ? s.answers[0]
                  : given;
              const state = autoSolution ? true : checked?.[s.index];
              const cls = clsx(
                classes.gap,
                state === true && classes.gapCorrect,
                state === false && classes.gapWrong,
              );
              return (
                <span key={idx} className={classes.gapWrap}>
                  {attrs.inputMode === "select" ? (
                    <select
                      className={cls}
                      disabled={readOnly}
                      style={{ width: `${inputWidth + 2}ch` }}
                      value={value}
                      aria-label={t("Gap {{n}}", { n: s.index + 1 })}
                      onChange={(e) => setAnswer(s.index, e.currentTarget.value)}
                    >
                      <option value="">{""}</option>
                      {words.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={cls}
                      readOnly={readOnly}
                      style={{ width: `${inputWidth}ch` }}
                      value={value}
                      spellCheck={false}
                      autoComplete="off"
                      aria-label={t("Gap {{n}}", { n: s.index + 1 })}
                      onChange={(e) => setAnswer(s.index, e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const all = (e.currentTarget.closest(`.${classes.text}`)?.querySelectorAll("input") ?? []) as NodeListOf<HTMLInputElement>;
                          const list = Array.from(all);
                          const next = list[list.indexOf(e.currentTarget) + 1];
                          if (next) next.focus();
                          else if (attrs.allowCheck) check();
                        }
                      }}
                    />
                  )}
                  {state === true && <IconCheck size={16} className={classes.markOk} />}
                  {state === false && <IconX size={16} className={classes.markBad} />}
                  {showSolution && !autoSolution && !isClozeAnswerCorrect(value, s.answers, attrs.caseSensitive) && (
                    <span className={classes.solution}>{s.answers.join(" / ")}</span>
                  )}
                </span>
              );
            })}
          </div>
        </>
      )}

      {gaps.length > 0 && (
        <Group justify="space-between" mt="md" pt="sm" className={classes.footer} data-cloze-interactive>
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
            {checked && (
              <Badge
                variant="light"
                color={correctCount === gaps.length ? "green" : correctCount === 0 ? "red" : "yellow"}
                tt="none"
              >
                {t("{{correct}} of {{total}} correct", { correct: correctCount, total: gaps.length })}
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
        <ClozeEditModal
          opened={editOpen}
          attrs={attrs}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setChecked(null);
            setEditOpen(false);
          }}
        />
      )}
      {resultsOpen && pageId && (
        <ClozeResultsModal
          opened={resultsOpen}
          pageId={pageId}
          clozeId={clozeId}
          title={attrs.title}
          onClose={() => setResultsOpen(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
