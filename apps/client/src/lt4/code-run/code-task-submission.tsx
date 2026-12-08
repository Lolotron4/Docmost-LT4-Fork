// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Abgabe einer Programmieraufgabe (nur Web). Der Code der lernenden Person
 * wird automatisch als Entwurf gespeichert; "Abgeben" lässt zuerst die
 * sichtbaren Tests laufen und schickt dann Code + Ergebnis. Wer die Seite
 * bearbeiten darf, öffnet über "Abgaben" die Ergebnisübersicht.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Group, Indicator, NativeSelect, Text, Tooltip } from "@mantine/core";
import { IconArrowBackUp, IconChecklist, IconSend } from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { codeTaskIsLocked, formatCodePoints, type CodeTaskStatus } from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { readLocalGroup, writeLocalGroup } from "../freetext/freetext-service";
import {
  CODE_STATUS_INFO,
  codeTaskMineKey,
  getMyCodeSubmissions,
  saveCodeSubmission,
  withdrawCodeSubmission,
  type ICodeSubmission,
} from "./code-task-service";
import { compactResults, type CodeTestRun } from "./code-tests";
import { NO_SUBMISSION, type CodeSubmissionArgs, type CodeSubmissionState, type CodeTaskServerApi } from "./code-task-types";
import CodeTaskResultsModal from "./code-task-results-modal";
import classes from "./code-run.module.css";

type SaveState = "idle" | "saving" | "saved" | "error";

export function makeUseCodeSubmission(getServer: () => CodeTaskServerApi | null) {
  return function useWebCodeSubmission(args: CodeSubmissionArgs): CodeSubmissionState {
    return useCodeSubmissionImpl(args, getServer());
  };
}

function useCodeSubmissionImpl(args: CodeSubmissionArgs, server: CodeTaskServerApi | null): CodeSubmissionState {
  const { t, i18n } = useTranslation();
  const { pageId, codeId, task } = args;
  const [currentUser] = useAtom(currentUserAtom);
  const serverMode = !!pageId && !!currentUser?.user?.id && !!codeId;
  const queryClient = useQueryClient();
  const mode = task.saveMode === "group" ? "group" : "person";
  const locale = i18n.resolvedLanguage || "de-DE";

  const mine = useQuery({
    queryKey: codeTaskMineKey(pageId || ""),
    queryFn: () => getMyCodeSubmissions(pageId!),
    enabled: serverMode && task.submit,
    staleTime: mode === "group" ? 5_000 : 30_000,
    refetchInterval: mode === "group" ? 10_000 : 60_000,
    retry: 1,
  });
  const ready = serverMode && task.submit && !!mine.data && !mine.isError;

  const eligibleGroups = useMemo(() => {
    const all = mine.data?.groups ?? [];
    return task.groupIds.length ? all.filter((g) => task.groupIds.includes(g.id)) : all;
  }, [mine.data?.groups, task.groupIds]);
  const [groupId, setGroupId] = useState<string | null>(() => readLocalGroup(codeId));
  const activeGroupId =
    mode === "group" && ready ? eligibleGroups.find((g) => g.id === groupId)?.id ?? eligibleGroups[0]?.id ?? null : null;
  const userId = currentUser?.user?.id ?? "guest";
  const scopeKey = mode === "group" ? `g:${activeGroupId ?? "none"}` : `u:${userId}`;
  const noGroup = mode === "group" && ready && eligibleGroups.length === 0;

  const item: ICodeSubmission | null = useMemo(
    () => mine.data?.items.find((i) => i.codeId === codeId && i.scopeKey === scopeKey) ?? null,
    [mine.data, codeId, scopeKey],
  );
  const status: CodeTaskStatus = item?.status ?? "draft";
  const locked = ready && codeTaskIsLocked(status);
  const active = ready && !args.canEdit && !noGroup;

  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [busy, setBusy] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const lastSaved = useRef<string | null>(null);
  const lastEdit = useRef(0);
  const loadedScope = useRef<string | null>(null);

  const updateCache = (saved: ICodeSubmission) => {
    queryClient.setQueryData(codeTaskMineKey(pageId!), (old: any) =>
      old
        ? {
            ...old,
            items: [...old.items.filter((i: any) => !(i.codeId === codeId && i.scopeKey === saved.scopeKey)), saved],
          }
        : old,
    );
    queryClient.invalidateQueries({ queryKey: ["lt4-code-task-results", pageId, codeId] });
  };

  async function push(code: string, submit = false, selfResults?: CodeTestRun[] | null) {
    if (!ready || !pageId) return null;
    if (mode === "group" && !activeGroupId) return null;
    setSaveState("saving");
    try {
      const saved = await saveCodeSubmission({
        pageId,
        codeId,
        scope: mode,
        groupId: activeGroupId,
        language: args.language,
        code,
        ...(selfResults ? { selfResults: compactResults(selfResults) } : {}),
        submit,
      });
      lastSaved.current = code;
      setSaveState("saved");
      updateCache(saved);
      return saved;
    } catch (err: any) {
      setSaveState("error");
      if (err?.response?.status === 409) queryClient.invalidateQueries({ queryKey: codeTaskMineKey(pageId) });
      throw err;
    }
  }

  // Stand vom Server übernehmen (erste Anzeige; in Gruppen auch später, solange hier niemand tippt)
  useEffect(() => {
    if (!active || !mine.data) return;
    const first = loadedScope.current !== scopeKey;
    if (!first && (mode !== "group" || Date.now() - lastEdit.current < 4000)) return;
    loadedScope.current = scopeKey;
    if (item) {
      lastSaved.current = item.code;
      if (!codeTaskIsLocked(item.status) && item.code !== args.code) args.setCode(item.code);
    } else if (first && mode === "person" && args.code.trim()) {
      // Schon im Browser gearbeitet (vor dem Einschalten der Abgabe / offline): hochladen
      lastSaved.current = args.code;
      push(args.code).catch(() => undefined);
    }
  }, [mine.data, scopeKey, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const debouncedPush = useDebouncedCallback((code: string) => {
    push(code).catch(() => undefined);
  }, 1500);

  // Automatisch speichern
  useEffect(() => {
    if (!active || locked || loadedScope.current !== scopeKey) return;
    if (lastSaved.current === null || args.code === lastSaved.current) return;
    lastEdit.current = Date.now();
    setSaveState("saving");
    debouncedPush(args.code);
  }, [args.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!args.code.trim()) return;
    setBusy(true);
    let results: CodeTestRun[] | null = null;
    try {
      results = task.tests.length ? await args.runVisibleTests() : [];
    } finally {
      setBusy(false);
    }
    if (results === null) return; // abgebrochen
    const passed = results.filter((r) => r.passed).length;
    modals.openConfirmModal({
      title: t("Submit program?"),
      children: (
        <Text size="sm">
          {task.tests.length
            ? t("{{passed}} of {{total}} visible tests passed.", { passed, total: results.length }) + " "
            : ""}
          {task.hidden.count ? t("Your teacher will also run {{count}} hidden tests.", { count: task.hidden.count }) + " " : ""}
          {t("After submitting you can no longer change the code (unless you withdraw the submission).")}
        </Text>
      ),
      labels: { confirm: t("Hand in"), cancel: t("Cancel") },
      onConfirm: async () => {
        setBusy(true);
        try {
          await push(args.code, true, results);
          notifications.show({ message: t("Submitted"), color: "green" });
        } catch (err: any) {
          notifications.show({ message: err?.response?.data?.message || t("Could not submit"), color: "red" });
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const withdraw = async () => {
    if (!pageId) return;
    setBusy(true);
    try {
      const saved = await withdrawCodeSubmission({ pageId, codeId, scope: mode, groupId: activeGroupId });
      updateCache(saved);
      args.setCode(saved.code);
      lastSaved.current = saved.code;
    } catch (err: any) {
      notifications.show({ message: err?.response?.data?.message || t("Error"), color: "red" });
    } finally {
      setBusy(false);
    }
  };

  /* ---------------------------------------------------- Lehrkraft-Knopf */

  const canCheck = serverMode && task.submit && !!mine.data?.canEdit;
  const toCheck = canCheck ? mine.data?.toCheck?.[codeId] ?? 0 : 0;
  const headerActions = canCheck ? (
    <>
      <Tooltip label={t("Submissions and results")} withinPortal>
        <Indicator label={toCheck} size={16} disabled={!toCheck} offset={4}>
          <Button size="compact-xs" variant="light" leftSection={<IconChecklist size={14} />} onClick={() => setResultsOpen(true)}>
            {t("Submissions")}
          </Button>
        </Indicator>
      </Tooltip>
      {resultsOpen && server && pageId && (
        <CodeTaskResultsModal
          opened
          onClose={() => {
            setResultsOpen(false);
            queryClient.invalidateQueries({ queryKey: codeTaskMineKey(pageId) });
          }}
          pageId={pageId}
          codeId={codeId}
          title={args.title}
          language={args.language}
          task={task}
          server={server}
        />
      )}
    </>
  ) : null;

  if (!task.submit || !serverMode) return NO_SUBMISSION;
  if (!active) return { ...NO_SUBMISSION, headerActions };

  /* ------------------------------------------------------- Abgabebereich */

  const info = CODE_STATUS_INFO[status];
  const date = (v: string | null) => (v ? new Date(v).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" }) : "");
  const footer = (
    <div className={classes.submission} data-code-run-interactive>
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Group gap="xs" wrap="wrap">
          <Badge color={info.color} variant="light">
            {t(info.label)}
          </Badge>
          {status === "graded" && item?.points !== null && item?.points !== undefined && (
            <Badge color="green" variant="filled">
              {t("{{points}} of {{max}} points", { points: formatCodePoints(item.points), max: formatCodePoints(item.maxPoints) })}
            </Badge>
          )}
          {mode === "group" && eligibleGroups.length > 1 && !locked ? (
            <NativeSelect
              size="xs"
              value={activeGroupId ?? ""}
              onChange={(e) => {
                setGroupId(e.currentTarget.value);
                writeLocalGroup(codeId, e.currentTarget.value);
              }}
              data={eligibleGroups.map((g) => ({ value: g.id, label: g.name }))}
              aria-label={t("Group")}
            />
          ) : mode === "group" && activeGroupId ? (
            <Text size="xs" c="dimmed">
              {t("Group: {{name}}", { name: eligibleGroups.find((g) => g.id === activeGroupId)?.name ?? "" })}
            </Text>
          ) : null}
          <Text size="xs" c="dimmed">
            {status === "submitted" && item?.submittedAt
              ? t("Submitted on {{date}}", { date: date(item.submittedAt) })
              : status === "graded"
                ? item?.gradedByName
                  ? t("Checked by {{name}}", { name: item.gradedByName })
                  : t("Checked")
                : saveState === "saving"
                  ? t("Saving…")
                  : saveState === "error"
                    ? t("Not saved")
                    : item || saveState === "saved"
                      ? t("Saved automatically")
                      : t("Your code is saved automatically.")}
          </Text>
        </Group>
        <Group gap="xs">
          {status === "submitted" && (
            <Button size="xs" variant="default" leftSection={<IconArrowBackUp size={14} />} onClick={withdraw} loading={busy}>
              {t("Withdraw")}
            </Button>
          )}
          {!locked && (
            <Button size="xs" leftSection={<IconSend size={14} />} onClick={submit} loading={busy} disabled={!args.code.trim()}>
              {t("Hand in")}
            </Button>
          )}
        </Group>
      </Group>
      {item?.feedback && (status === "graded" || status === "returned") && (
        <div className={classes.feedback}>
          <Text size="xs" c="dimmed" mb={2}>
            {t("Feedback")}
            {item.gradedByName ? ` · ${item.gradedByName}` : ""}
          </Text>
          <Text size="sm">{item.feedback}</Text>
        </div>
      )}
      {status === "returned" && (
        <Text size="xs" c="orange" mt={6}>
          {t("Your teacher returned the program for revision. Change it and submit again.")}
        </Text>
      )}
    </div>
  );

  const checked = status === "graded" && item?.results ? (item.results as CodeTestRun[]) : null;
  return {
    active: true,
    locked,
    lockedCode: locked ? item?.code ?? null : null,
    lockedLabel: t(info.label),
    checkedResults: checked,
    footer,
    headerActions,
  };
}
