// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Whiteboard-Block in der Web-App. Auf Seiten läuft er live über das
 * Yjs-Dokument der Seite: alle, die die Seite offen haben, sehen die
 * Zeichnung sofort, und wer Schreibrecht hat, zeichnet gleichzeitig mit.
 * Wer etwas geändert hat, speichert nach kurzer Pause zusätzlich ein Bild
 * (SVG mit Szene) als Anhang, für Export, Freigaben und Kopien.
 *
 * Ohne Live-Dokument (z. B. im Vorlagen-Editor) wird das Board wie die
 * Excalidraw-Zeichnung des Kerns im Dialog bearbeitet und beim Schließen
 * gespeichert.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import {
  ActionIcon,
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Menu,
  Text,
  TextInput,
  Tooltip,
  useComputedColorScheme,
} from "@mantine/core";
import {
  IconArrowsMaximize,
  IconChalkboard,
  IconDots,
  IconLayoutBottombarExpand,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import ReactClearModal from "react-clear-modal";
import clsx from "clsx";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { stopFieldDragStart, type WhiteboardAttributes } from "@docmost/editor-ext";
import { uploadFile } from "@/features/page/services/page-service.ts";
import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import { notifyDiagramSaveError } from "@/features/editor/components/common/diagram-save-error";
import { svgStringToFile } from "@/lib";
import WhiteboardBoard, { excalidrawLang, type UploadBoardFile } from "./whiteboard-board";
import WhiteboardPreview from "./whiteboard-preview";
import {
  type BinaryFileLike,
  type BoardElement,
  type BoardPeer,
  loadBoardFiles,
  WhiteboardSync,
} from "./whiteboard-sync";
import { exportBoardSvg, readBoardSvg, WHITEBOARD_FILE_NAME } from "./whiteboard-file";
import classes from "./whiteboard.module.css";

/** Nach eigener Änderung so lange warten, bevor das Bild gespeichert wird */
const SNAPSHOT_DELAY = 8000;

const HEIGHTS = [
  { value: 280, label: "Small" },
  { value: 420, label: "Medium" },
  { value: 640, label: "Large" },
];

function fileUrl(src?: string | null) {
  if (!src) return null;
  return src;
}

function dataUrlToFile(dataURL: string, mimeType: string, name: string) {
  const [, b64 = ""] = dataURL.split(",");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mimeType });
}

function PeerAvatars({ peers, max = 5 }: { peers: BoardPeer[]; max?: number }) {
  // eine Person kann mehrere Tabs offen haben
  const unique = useMemo(() => {
    const seen = new Map<string, BoardPeer>();
    for (const p of peers) seen.set(p.userId || String(p.clientId), p);
    return [...seen.values()];
  }, [peers]);
  if (!unique.length) return null;
  return (
    <Tooltip.Group openDelay={200}>
      <Avatar.Group spacing="xs">
        {unique.slice(0, max).map((p) => (
          <Tooltip key={p.clientId} label={p.name} withArrow>
            <Avatar
              size={26}
              radius="xl"
              src={p.avatarUrl || undefined}
              name={p.name}
              style={{ outline: `2px solid ${p.color}` }}
            />
          </Tooltip>
        ))}
        {unique.length > max && (
          <Avatar size={26} radius="xl">
            +{unique.length - max}
          </Avatar>
        )}
      </Avatar.Group>
    </Tooltip.Group>
  );
}

export default function WhiteboardView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected, deleteNode } = props;
  const attrs = node.attrs as WhiteboardAttributes;
  const { t, i18n } = useTranslation();
  const theme = useComputedColorScheme();
  const [opened, setOpened] = useState(false);

  // Bearbeiten/Lesen-Umschalter der Seite: setEditable(x, false) meldet sich
  // nicht als Ereignis, ändert aber contenteditable am Editor-Element.
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    const check = () => setEditable(editor.isEditable);
    check();
    const dom = editor.view?.dom;
    if (!dom) return;
    const observer = new MutationObserver(check);
    observer.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    return () => observer.disconnect();
  }, [editor]);
  const canEdit = !!editable && !!getEditorUploadTarget(editor);

  // Live-Dokument der Seite (nur im Seiten-Editor mit Zusammenarbeit)
  const collab = useMemo(() => {
    const ext = editor.extensionManager.extensions.find((e) => e.name === "collaboration");
    const doc = ext?.options?.document;
    const provider = ext?.options?.provider;
    return doc ? { doc, provider } : null;
  }, [editor]);

  const sync = useMemo(
    () =>
      collab && attrs.boardId
        ? new WhiteboardSync(collab.doc, attrs.boardId, collab.provider?.awareness ?? null)
        : null,
    [collab, attrs.boardId],
  );
  useEffect(() => () => sync?.destroy(), [sync]);

  // Wer ist gerade im Board?
  const [peers, setPeers] = useState<BoardPeer[]>([]);
  useEffect(() => {
    if (!sync) return;
    setPeers(sync.getPeers());
    return sync.subscribePeers(() => setPeers(sync.getPeers()));
  }, [sync]);

  // Immer die neuesten Werte für asynchrone Speichervorgänge
  const latest = useRef({ attrs, updateAttributes, canEdit });
  latest.current = { attrs, updateAttributes, canEdit };

  const uploadBoardFile: UploadBoardFile = useCallback(
    async (file) => {
      const target = getEditorUploadTarget(editor);
      if (!target) throw new Error("no upload target");
      const ext = file.mimeType.split("/")[1]?.replace("svg+xml", "svg") || "png";
      const att = await uploadFile(
        dataUrlToFile(file.dataURL, file.mimeType, `whiteboard-bild.${ext}`),
        target,
      );
      return `/api/files/${att.id}/${att.fileName}`;
    },
    [editor],
  );

  // ---------- Bild speichern ----------
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const dirty = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [savingState, setSavingState] = useState(false);

  const saveSnapshot = useCallback(
    async (notifyOnError = false) => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      if (saving.current) await saving.current;
      if (!dirty.current || !latest.current.canEdit) return;
      const target = getEditorUploadTarget(editor);
      if (!target) return;
      dirty.current = false;
      const run = (async () => {
        setSavingState(true);
        try {
          const api = apiRef.current;
          let elements: BoardElement[];
          let files: Record<string, BinaryFileLike>;
          if (sync) {
            elements = sync.getElements(false);
            if (api) files = api.getFiles() as any;
            else {
              files = {};
              for (const f of await loadBoardFiles(sync.getFileRefs())) files[f.id] = f;
            }
          } else {
            if (!api) return;
            elements = api.getSceneElements() as any;
            files = api.getFiles() as any;
          }
          const svg = await exportBoardSvg(elements, files);
          const file = await svgStringToFile(svg, WHITEBOARD_FILE_NAME);
          const att = await uploadFile(file, target, latest.current.attrs.attachmentId || undefined);
          if (!editor.isDestroyed) {
            try {
              latest.current.updateAttributes({
                attachmentId: att.id,
                src: `/api/files/${att.id}/${att.fileName}?t=${new Date(att.updatedAt).getTime()}`,
              });
            } catch {
              // Block wurde inzwischen gelöscht
            }
          }
        } catch (err) {
          dirty.current = true;
          if (notifyOnError) notifyDiagramSaveError(err);
          else console.error("Whiteboard: Bild konnte nicht gespeichert werden", err);
        } finally {
          setSavingState(false);
        }
      })();
      saving.current = run;
      await run;
      saving.current = null;
    },
    [editor, sync],
  );

  const markDirty = useCallback(() => {
    dirty.current = true;
    if (!sync) return; // ohne Live-Modus wird beim Schließen gespeichert
    if (!timer.current) {
      timer.current = setTimeout(() => {
        timer.current = null;
        void saveSnapshot();
      }, SNAPSHOT_DELAY);
    }
  }, [sync, saveSnapshot]);

  // Beim Verlassen der Seite noch speichern (best effort)
  useEffect(
    () => () => {
      if (dirty.current) void saveSnapshot();
    },
    [saveSnapshot],
  );

  // ---------- Erstbefüllung aus dem gespeicherten Bild ----------
  // (Kopie eines Boards, aus Datei importierte Seite, zurückgesetztes Dokument)
  useEffect(() => {
    if (!sync || !canEdit || !attrs.src) return;
    let cancelled = false;
    const provider = collab?.provider;
    const run = async () => {
      if (cancelled || !sync.isEmpty()) return;
      try {
        const res = await fetch(attrs.src, { credentials: "include" });
        if (!res.ok) return;
        const { elements, files } = await readBoardSvg(await res.blob());
        if (cancelled || !sync.isEmpty() || !elements.length) return;
        sync.seed(elements);
        void sync.pushFiles(files as any, uploadBoardFile);
      } catch (err) {
        console.warn("Whiteboard: gespeichertes Bild nicht lesbar", err);
      }
    };
    if (!provider || provider.isSynced) {
      void run();
      return () => {
        cancelled = true;
      };
    }
    const onSynced = () => {
      provider.off?.("synced", onSynced);
      void run();
    };
    provider.on?.("synced", onSynced);
    return () => {
      cancelled = true;
      provider.off?.("synced", onSynced);
    };
  }, [sync, canEdit, attrs.src, collab, uploadBoardFile]);

  // ---------- Öffnen/Schließen ----------
  const [fileScene, setFileScene] = useState<{
    elements: BoardElement[];
    files: Record<string, BinaryFileLike>;
  } | null>(null);
  const [loadingScene, setLoadingScene] = useState(false);

  const open = useCallback(async () => {
    if (!sync) {
      // ohne Live-Modus: Szene aus dem gespeicherten Bild laden
      setLoadingScene(true);
      try {
        if (attrs.src) {
          const res = await fetch(attrs.src, { credentials: "include" });
          setFileScene(res.ok ? await readBoardSvg(await res.blob()) : { elements: [], files: {} });
        } else {
          setFileScene({ elements: [], files: {} });
        }
      } finally {
        setLoadingScene(false);
      }
      dirty.current = false;
    }
    setOpened(true);
  }, [sync, attrs.src]);

  const close = useCallback(async () => {
    await saveSnapshot(!sync);
    setOpened(false);
    setFileScene(null);
    apiRef.current = null;
  }, [saveSnapshot, sync]);

  useEffect(() => {
    const storage = (editor.storage as any)?.whiteboard;
    if (storage?.autoOpenId && storage.autoOpenId === attrs.boardId) {
      storage.autoOpenId = null;
      // gleich ein (leeres) Bild anlegen, damit später alle denselben Anhang ersetzen
      if (!attrs.attachmentId) {
        dirty.current = true;
        void saveSnapshot();
      }
      void open();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrs.boardId]);

  // Titel ändern
  const [title, setTitle] = useState(attrs.title || "");
  useEffect(() => setTitle(attrs.title || ""), [attrs.title]);
  const commitTitle = () => {
    const v = title.trim();
    if (v !== (attrs.title || "")) updateAttributes({ title: v });
  };

  const label = attrs.title || t("Whiteboard");
  const live = !!sync;

  return (
    <NodeViewWrapper
      className={clsx(classes.block, selected && "ProseMirror-selectednode")}
      contentEditable={false}
      data-drag-handle
      // Text in Feldern ziehen ist Textauswahl, nicht "Block verschieben"
      onDragStartCapture={stopFieldDragStart}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header} gap="xs">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconChalkboard size={18} className={classes.icon} />
          <Text fw={600} size="sm" truncate>
            {label}
          </Text>
          {live && (
            <Tooltip label={t("Everyone with this page open sees changes immediately")} withArrow>
              <Badge size="xs" variant="light" color="green">
                {t("Live")}
              </Badge>
            </Tooltip>
          )}
        </Group>
        <Group gap={8} wrap="nowrap" data-whiteboard-interactive>
          <PeerAvatars peers={peers} />
          {canEdit && (
            <Menu position="bottom-end" withinPortal shadow="md">
              <Menu.Target>
                <ActionIcon variant="subtle" color="gray" aria-label={t("More")}>
                  <IconDots size={16} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{t("Preview height")}</Menu.Label>
                {HEIGHTS.map((h) => (
                  <Menu.Item
                    key={h.value}
                    leftSection={<IconLayoutBottombarExpand size={14} />}
                    onClick={() => updateAttributes({ height: h.value })}
                    fw={attrs.height === h.value ? 600 : undefined}
                  >
                    {t(h.label)}
                  </Menu.Item>
                ))}
                <Menu.Divider />
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => deleteNode()}
                >
                  {t("Delete")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
          <Button
            size="compact-sm"
            variant={canEdit ? "filled" : "default"}
            leftSection={<IconArrowsMaximize size={14} />}
            loading={loadingScene}
            onClick={() => void open()}
            disabled={!sync && !attrs.src && !canEdit}
          >
            {canEdit ? (live ? t("Draw together") : t("Draw")) : t("View whiteboard")}
          </Button>
        </Group>
      </Group>

      <Box
        className={classes.preview}
        onDoubleClick={() => void open()}
        style={{ background: theme === "dark" ? "#121212" : "#fff" }}
      >
        <WhiteboardPreview
          sync={sync}
          src={fileUrl(attrs.src)}
          height={attrs.height || 420}
          theme={theme}
          empty={
            <Text size="sm" c="dimmed">
              {canEdit
                ? t("Empty whiteboard. Double-click to draw.")
                : t("This whiteboard is still empty.")}
            </Text>
          }
        />
      </Box>

      <ReactClearModal
        style={{ backgroundColor: "rgba(0, 0, 0, 0.5)", padding: 0, zIndex: 200 }}
        isOpen={opened}
        onRequestClose={() => void close()}
        disableCloseOnBgClick={true}
        // Escape gehört Excalidraw (Auswahl/Werkzeug beenden), nicht dem Dialog
        disableCloseOnEsc={true}
        contentProps={{ style: { padding: 0, width: "96vw" } }}
      >
        <Group
          justify="space-between"
          wrap="nowrap"
          bg="var(--mantine-color-body)"
          p="xs"
          gap="sm"
        >
          <Group gap="xs" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <IconChalkboard size={18} className={classes.icon} />
            {canEdit ? (
              <TextInput
                size="xs"
                value={title}
                placeholder={t("Whiteboard")}
                onChange={(e) => setTitle(e.currentTarget.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
                style={{ width: 260, maxWidth: "40vw" }}
                aria-label={t("Title")}
              />
            ) : (
              <Text fw={600} size="sm" truncate>
                {label}
              </Text>
            )}
            {live ? (
              <Text size="xs" c="dimmed" visibleFrom="sm">
                {canEdit
                  ? t("Live: everyone on this page draws together")
                  : t("Live view (read only)")}
              </Text>
            ) : null}
          </Group>
          <Group gap="sm" wrap="nowrap">
            <PeerAvatars peers={peers} max={8} />
            {savingState && <Loader size="xs" />}
            <Button
              size="compact-sm"
              onClick={() => void close()}
              leftSection={<IconX size={14} />}
              variant="default"
            >
              {canEdit && !live ? t("Save & Exit") : t("Close")}
            </Button>
          </Group>
        </Group>
        <div style={{ height: "88vh" }}>
          {opened && (
            <WhiteboardBoard
              sync={sync}
              initialElements={fileScene?.elements}
              initialFiles={fileScene?.files as any}
              viewMode={!canEdit}
              theme={theme}
              langCode={excalidrawLang(i18n.language)}
              onApi={(api) => {
                apiRef.current = api;
              }}
              onLocalChange={markDirty}
              uploadFile={canEdit ? uploadBoardFile : undefined}
            />
          )}
        </div>
      </ReactClearModal>
    </NodeViewWrapper>
  );
}
