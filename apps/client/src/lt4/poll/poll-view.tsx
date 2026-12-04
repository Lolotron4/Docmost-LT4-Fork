// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Umfrage-Block im Editor. Alle mit Zugriff auf die Seite (auch nur lesend)
 * können abstimmen; die Stimmen liegen auf dem Server (/polls/*), Ergebnisse
 * werden alle paar Sekunden aktualisiert. Wer bearbeiten darf, sieht immer die
 * Ergebnisse, kann die Umfrage beenden und bearbeiten.
 */
import { useEffect, useMemo, useState } from "react";
import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconCalendarEvent,
  IconChartBar,
  IconLock,
  IconLockOpen,
  IconPencil,
  IconSpy,
  IconTrash,
  IconUsersGroup,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type PollChoices,
  isPollClosed,
  normalizePollAttrs,
  pollVisibleOptions,
  validatePollVote,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getClozeGroups } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import PollBody from "./poll-body";
import PollEditModal from "./poll-edit-modal";
import {
  getPollState,
  notifyPollClosed,
  pollStateKey,
  resetPollVotes,
  retractPollVote,
  votePoll,
} from "./poll-service";

const same = (a: PollChoices, b: PollChoices) => {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return (
    ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k])
  );
};

function errorText(err: any): string {
  const msg = err?.response?.data?.message;
  return typeof msg === "string"
    ? msg
    : Array.isArray(msg)
      ? String(msg[0])
      : "Could not save";
}

export default function PollView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t, i18n } = useTranslation();
  const attrs = useMemo(() => normalizePollAttrs(node.attrs), [node.attrs]);
  const pollId = attrs.pollId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const userId = currentUser?.user?.id ?? null;
  const serverMode = !!pageId && !!userId;
  const queryClient = useQueryClient();

  // Ablauf ("endet um …") ohne Neuladen bemerken
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!attrs.closesAt || attrs.closed) return;
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [attrs.closesAt, attrs.closed]);
  const closed = isPollClosed(attrs, new Date(now));

  const state = useQuery({
    queryKey: pollStateKey(pageId || ""),
    queryFn: () => getPollState(pageId!),
    enabled: serverMode,
    staleTime: 2_000,
    // Ergebnisse live: alle 5 s neu laden (neu eingefügte Umfrage: schneller, bis sie gespeichert ist)
    refetchInterval: (q) =>
      q.state.data && !q.state.data.polls?.[pollId] ? 2_000 : 5_000,
    retry: 1,
  });
  const st = state.data?.polls?.[pollId] ?? null;
  const notSaved = serverMode && !!state.data && !st;
  const saved = st?.myVote?.choices ?? null;

  const [draft, setDraft] = useState<PollChoices>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Gespeicherte Stimme übernehmen, solange hier nichts geändert wurde
  useEffect(() => {
    if (!dirty) setDraft(saved ?? {});
  }, [JSON.stringify(saved), dirty]);

  useEffect(() => {
    const storage = (editor.storage as any)?.poll;
    if (
      storage?.autoOpenId &&
      storage.autoOpenId === pollId &&
      editor.isEditable
    ) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [pollId]);

  const canEditPage = editor.isEditable;
  const options = pollVisibleOptions(attrs.kind, attrs.options);
  const canVote = serverMode && !closed && !!st?.canVote && !notSaved;
  const check = validatePollVote(attrs, draft);
  const changed = !same(draft, saved ?? {});

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: pollStateKey(pageId || "") });

  async function submit() {
    if (!pageId || !check.ok) return;
    setBusy(true);
    setError(null);
    try {
      await votePoll({ pageId, pollId, choices: check.choices });
      setDirty(false);
      await refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function retract() {
    if (!pageId) return;
    setBusy(true);
    setError(null);
    try {
      await retractPollVote({ pageId, pollId });
      setDirty(false);
      setDraft({});
      await refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function toggleClosed() {
    if (closed) {
      // Wieder öffnen: abgelaufenes Ende entfernen
      updateAttributes({
        closed: false,
        ...(attrs.closesAt &&
        isPollClosed({ closed: false, closesAt: attrs.closesAt })
          ? { closesAt: "" }
          : {}),
      });
      return;
    }
    modals.openConfirmModal({
      title: t("End poll"),
      children: (
        <Text size="sm">
          {t(
            "After ending, nobody can vote any more. You can reopen the poll later.",
          )}
        </Text>
      ),
      labels: { confirm: t("End poll"), cancel: t("Cancel") },
      onConfirm: () => {
        updateAttributes({ closed: true });
        if (pageId)
          notifyPollClosed({ pageId, pollId, question: attrs.question }).catch(
            () => {},
          );
      },
    });
  }

  function resetAll() {
    if (!pageId) return;
    modals.openConfirmModal({
      title: t("Delete all votes"),
      children: (
        <Text size="sm">
          {t("Delete all votes in this poll? This cannot be undone.")}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        try {
          await resetPollVotes({ pageId, pollId });
          setDirty(false);
          setDraft({});
          await refresh();
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  const locale = i18n.resolvedLanguage || "de-DE";
  const endLabel = attrs.closesAt
    ? new Date(attrs.closesAt).toLocaleString(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;
  const kindLabel =
    attrs.kind === "schedule"
      ? t("Find a date")
      : attrs.kind === "multiple"
        ? t("Several options")
        : t("One option");
  const hiddenHint =
    st && !st.resultsVisible
      ? attrs.resultsVisibility === "afterVote"
        ? t("Results are shown after you have voted.")
        : attrs.resultsVisibility === "afterClose"
          ? t("Results are shown when the poll has ended.")
          : t("Only people who can edit the page see the results.")
      : null;

  const missing = st?.missing ?? null;
  const missingCount = st?.missingCount ?? null;

  return (
    <NodeViewWrapper
      className={clsx(
        clozeClasses.wrapper,
        selected && editor.isEditable && clozeClasses.selected,
      )}
      contentEditable={false}
    >
      <Group
        justify="space-between"
        wrap="nowrap"
        className={clozeClasses.header}
        align="flex-start"
      >
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          {attrs.kind === "schedule" ? (
            <IconCalendarEvent size={18} className={clozeClasses.headerIcon} />
          ) : (
            <IconChartBar size={18} className={clozeClasses.headerIcon} />
          )}
          <Text fw={600} style={{ wordBreak: "break-word" }}>
            {attrs.question || t("Poll")}
          </Text>
        </Group>
        <Group gap={6} wrap="nowrap" data-poll-interactive>
          <Badge
            variant="light"
            color="gray"
            tt="none"
            radius="sm"
            className={clozeClasses.modeBadge}
          >
            {kindLabel}
          </Badge>
          {attrs.anonymous && (
            <Tooltip label={t("Nobody sees who voted for what.")} withArrow>
              <Badge
                variant="light"
                color="dark"
                tt="none"
                radius="sm"
                leftSection={<IconSpy size={12} />}
              >
                {t("Anonymous")}
              </Badge>
            </Tooltip>
          )}
          {attrs.groupIds.length > 0 && (
            <Tooltip label={t("Only certain groups may vote.")} withArrow>
              <Badge
                variant="light"
                color="teal"
                tt="none"
                radius="sm"
                className={clozeClasses.modeBadge}
                leftSection={<IconUsersGroup size={12} />}
              >
                {t("Groups")}
              </Badge>
            </Tooltip>
          )}
          {closed ? (
            <Badge variant="light" color="red" tt="none" radius="sm">
              {t("Ended")}
            </Badge>
          ) : endLabel ? (
            <Badge
              variant="dot"
              color="blue"
              tt="none"
              radius="sm"
              className={clozeClasses.modeBadge}
            >
              {t("Ends {{date}}", { date: endLabel })}
            </Badge>
          ) : null}
          {canEditPage && serverMode && (
            <Tooltip
              label={closed ? t("Reopen poll") : t("End poll")}
              withArrow
            >
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={toggleClosed}
                aria-label={closed ? t("Reopen poll") : t("End poll")}
              >
                {closed ? <IconLockOpen size={18} /> : <IconLock size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
          {canEditPage && (
            <Tooltip label={t("Edit poll")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => setEditOpen(true)}
                aria-label={t("Edit poll")}
              >
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {attrs.description && (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>
            {attrs.description}
          </Text>
        </Box>
      )}

      {options.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">
          {canEditPage
            ? t("No options yet. Click the pencil to add options.")
            : t("This poll is still empty.")}
        </Text>
      ) : (
        <PollBody
          attrs={attrs}
          draft={draft}
          meId={userId}
          results={st?.resultsVisible ? st.results : null}
          onChange={
            canVote
              ? (next) => {
                  setDraft(next);
                  setDirty(true);
                  setError(null);
                }
              : undefined
          }
        />
      )}

      {options.length > 0 && (
        <Group
          justify="space-between"
          mt="md"
          pt="sm"
          className={clozeClasses.footer}
          data-poll-interactive
        >
          <Group gap="xs">
            {canVote && (
              <Button
                size="xs"
                onClick={submit}
                loading={busy}
                disabled={!check.ok || !changed}
              >
                {saved ? t("Change vote") : t("Vote")}
              </Button>
            )}
            {canVote && dirty && changed && saved && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                onClick={() => {
                  setDraft(saved);
                  setDirty(false);
                }}
              >
                {t("Cancel")}
              </Button>
            )}
            {canVote && saved && attrs.allowChange && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconArrowBackUp size={14} />}
                onClick={retract}
                disabled={busy}
              >
                {t("Withdraw vote")}
              </Button>
            )}
            {canEditPage && serverMode && (st?.voters ?? 0) > 0 && (
              <Tooltip label={t("Delete all votes")} withArrow>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={resetAll}
                  aria-label={t("Delete all votes")}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            )}
            {error && (
              <Text size="xs" c="red">
                {t(error)}
              </Text>
            )}
          </Group>
          <Group gap="xs">
            <Text size="xs" c="dimmed">
              {!serverMode && t("Sign in to vote.")}
              {serverMode &&
                notSaved &&
                t("The poll is being saved, voting starts in a moment …")}
              {serverMode &&
                st &&
                !canVote &&
                st.blockedReason === "group" &&
                t("Only certain groups may vote in this poll.")}
              {serverMode &&
                st &&
                st.blockedReason === "voted" &&
                t("You have voted. Your vote cannot be changed.")}
              {serverMode && st && closed && t("This poll has ended.")}
              {serverMode &&
                st &&
                !closed &&
                st.blockedReason !== "voted" &&
                saved &&
                !dirty &&
                t("Your vote has been counted.")}
            </Text>
            {hiddenHint && (
              <Text size="xs" c="dimmed">
                {hiddenHint}
              </Text>
            )}
            {st?.voters !== null && st?.voters !== undefined && (
              <Badge variant="light" color="blue" tt="none">
                {t("{{count}} votes", { count: st.voters })}
              </Badge>
            )}
          </Group>
        </Group>
      )}

      {canEditPage &&
        options.length > 0 &&
        missingCount !== null &&
        missingCount > 0 && (
          <Text size="xs" c="dimmed" mt={6}>
            {missing
              ? t("Not voted yet ({{count}}): {{names}}", {
                  count: missingCount,
                  names:
                    missing
                      .slice(0, 12)
                      .map((m) => m.name || "?")
                      .join(", ") + (missingCount > 12 ? " …" : ""),
                })
              : t("{{count}} people have not voted yet.", {
                  count: missingCount,
                })}
          </Text>
        )}

      {editOpen && (
        <PollEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={getClozeGroups}
          hasVotes={(st?.voters ?? 0) > 0}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
