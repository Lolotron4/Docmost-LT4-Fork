// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lernkarten im Editor (Web). Alle mit Leserecht können lernen; der Lernstand
 * wird pro Person auf dem Server gespeichert und zusätzlich im Browser, damit
 * auch offline (PWA) weitergelernt werden kann. Beim nächsten Laden werden
 * beide Stände pro Karte zusammengeführt. Wer bearbeiten darf, sieht den Stift
 * und den Lernstand aller.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { ActionIcon, Badge, Box, Group, Text, Tooltip } from "@mantine/core";
import { IconCards, IconChartBar, IconPencil } from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type FlashcardProgress,
  type FlashcardProgressEntry,
  type FlashcardsAttributes,
  flashcardItems,
  flashcardProgressNewer,
  mergeFlashcardProgress,
  normalizeFlashcards,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import {
  flashcardsMineKey,
  getMyFlashcards,
  readLocalProgress,
  resetFlashcards,
  saveFlashcards,
  writeLocalProgress,
} from "./flashcards-service";
import clozeClasses from "../cloze/cloze.module.css";
import FlashcardsPanel from "./flashcards-panel";
import FlashcardsEditModal from "./flashcards-edit-modal";
import FlashcardsResultsModal from "./flashcards-results-modal";

type SaveState = "idle" | "saving" | "saved" | "local" | "error";

export default function FlashcardsView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as FlashcardsAttributes;
  const deckId = attrs.deckId || "";
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const userId = currentUser?.user?.id ?? "guest";
  const persist = attrs.saveMode !== "none";
  const serverMode = !!pageId && !!currentUser?.user?.id && persist;
  const queryClient = useQueryClient();

  const mine = useQuery({
    queryKey: flashcardsMineKey(pageId || ""),
    queryFn: () => getMyFlashcards(pageId!),
    enabled: serverMode,
    staleTime: 60_000,
    retry: 1,
  });

  const [progress, setProgress] = useState<FlashcardProgress>(() =>
    persist ? readLocalProgress(pageId, deckId, userId) : {},
  );
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editOpen, setEditOpen] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const merged = useRef(false);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const cardCount = useMemo(
    () => flashcardItems(normalizeFlashcards(attrs.cards), attrs.direction || "front").length,
    [attrs.cards, attrs.direction],
  );

  async function pushToServer(sessionDone = false) {
    if (!persist) return;
    if (!serverMode || !pageId || !deckId) {
      setSaveState("local");
      return;
    }
    setSaveState("saving");
    try {
      const res = await saveFlashcards({ pageId, deckId, progress: progressRef.current, sessionDone });
      // Stand vom Server (evtl. von anderen Geräten ergänzt) übernehmen
      setProgress((p) => {
        const next = mergeFlashcardProgress(p, res.progress);
        writeLocalProgress(pageId, deckId, userId, next);
        return next;
      });
      setSaveState("saved");
      queryClient.invalidateQueries({ queryKey: ["lt4-flashcards-results", pageId, deckId] });
    } catch {
      // bleibt im Browser und wird beim nächsten Laden hochgeladen
      setSaveState("error");
    }
  }

  const debouncedPush = useDebouncedCallback(() => pushToServer(false), 1200);

  // Server-Stand einmal mit dem Browser-Stand zusammenführen
  useEffect(() => {
    if (!serverMode || !mine.data || merged.current) return;
    merged.current = true;
    const server = mine.data.items.find((i) => i.deckId === deckId)?.progress ?? {};
    const local = readLocalProgress(pageId, deckId, userId);
    const next = mergeFlashcardProgress(server, local);
    setProgress((p) => mergeFlashcardProgress(next, p));
    writeLocalProgress(pageId, deckId, userId, next);
    // offline Gelerntes nachträglich hochladen
    if (flashcardProgressNewer(server, local)) {
      progressRef.current = next;
      pushToServer(false);
    }
  }, [mine.data, serverMode]);

  useEffect(() => {
    if (!persist) setProgress({});
  }, [persist]);

  useEffect(() => {
    const storage = (editor.storage as any)?.flashcards;
    if (storage?.autoOpenId && storage.autoOpenId === deckId && editor.isEditable) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [deckId]);

  const canEdit = editor.isEditable;
  const canViewResults = serverMode && canEdit && !!mine.data?.canEdit;

  const onRate = (key: string, entry: FlashcardProgressEntry) => {
    setProgress((p) => {
      const next = { ...p, [key]: entry };
      progressRef.current = next;
      writeLocalProgress(pageId, deckId, userId, next);
      return next;
    });
    debouncedPush();
  };

  const onSessionDone = () => {
    debouncedPush.cancel?.();
    pushToServer(true);
  };

  const onReset = () =>
    modals.openConfirmModal({
      title: t("Reset progress"),
      children: (
        <Text size="sm">{t("Put all cards back into the first compartment? Your progress for these cards is deleted.")}</Text>
      ),
      labels: { confirm: t("Reset"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        debouncedPush.cancel?.();
        setProgress({});
        progressRef.current = {};
        writeLocalProgress(pageId, deckId, userId, null);
        if (serverMode && pageId) {
          try {
            await resetFlashcards({ pageId, deckId });
            setSaveState("idle");
            queryClient.invalidateQueries({ queryKey: flashcardsMineKey(pageId) });
          } catch {
            setSaveState("error");
          }
        }
      },
    });

  const status =
    attrs.saveMode === "none"
      ? t("Progress is not saved")
      : saveState === "saving"
        ? t("Saving...")
        : saveState === "saved"
          ? t("Saved")
          : saveState === "local"
            ? t("Saved in this browser only")
            : saveState === "error"
              ? t("Saved in this browser, will be uploaded later")
              : null;

  return (
    <NodeViewWrapper
      className={clsx(clozeClasses.wrapper, selected && canEdit && clozeClasses.selected)}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconCards size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || t("Flashcards")}</Text>
          {cardCount > 0 && (
            <Text size="sm" c="dimmed">
              {t("{{count}} cards", { count: cardCount })}
            </Text>
          )}
        </Group>
        <Group gap={6} wrap="nowrap" data-flashcards-interactive>
          <Tooltip
            label={
              persist
                ? t("Everyone has their own card box. Cards come back depending on how well you know them.")
                : t("Progress is not saved, every visit starts from the beginning.")
            }
            withArrow
            multiline
            w={260}
          >
            <Badge variant="dot" color={persist ? "blue" : "gray"} tt="none" radius="sm" className={clozeClasses.modeBadge}>
              {persist ? t("Saved per person") : t("Not saved")}
            </Badge>
          </Tooltip>
          {canViewResults && (
            <Tooltip label={t("Learning progress of all")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setResultsOpen(true)} aria-label={t("Learning progress of all")}>
                <IconChartBar size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip label={t("Edit flashcards")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit flashcards")}>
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

      <FlashcardsPanel
        deckId={deckId}
        attrs={attrs}
        progress={progress}
        persist={persist}
        canEdit={canEdit}
        onRate={onRate}
        onSessionDone={onSessionDone}
        onReset={onReset}
        status={status}
      />

      {editOpen && (
        <FlashcardsEditModal
          opened={editOpen}
          attrs={attrs}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
      {resultsOpen && pageId && (
        <FlashcardsResultsModal
          opened={resultsOpen}
          pageId={pageId}
          deckId={deckId}
          title={attrs.title}
          onClose={() => setResultsOpen(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
