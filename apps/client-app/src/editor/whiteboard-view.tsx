// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Whiteboard-Block in der Client-App. Ohne Server gibt es kein gemeinsames
// Zeichnen: das Board wird lokal bearbeitet und als SVG mit eingebetteter
// Szene im Tresor gespeichert (gleiches Format wie auf dem Server, darum
// klappen Export/Import per .lt4docs in beide Richtungen).
import { useCallback, useEffect, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Box, Button, Group, Modal, Text, TextInput, useComputedColorScheme } from "@mantine/core";
import { IconArrowsMaximize, IconChalkboard, IconDeviceFloppy } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import type { WhiteboardAttributes } from "@docmost/editor-ext";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import WhiteboardBoard from "../../../client/src/lt4/whiteboard/whiteboard-board";
import WhiteboardPreview from "../../../client/src/lt4/whiteboard/whiteboard-preview";
import {
  exportBoardSvg,
  readBoardSvg,
  WHITEBOARD_FILE_NAME,
} from "../../../client/src/lt4/whiteboard/whiteboard-file";
import type { BinaryFileLike, BoardElement } from "../../../client/src/lt4/whiteboard/whiteboard-sync";
import classes from "../../../client/src/lt4/whiteboard/whiteboard.module.css";
import { attachmentUrl } from "./attachment-cache";
import { useStore } from "../lib/store";
import { errorText } from "../lib/native";

/** Seite, zu der der Editor gehört (setzt page-editor.tsx) */
export const WHITEBOARD_PAGE_KEY = "lt4PageId";

export default function WhiteboardView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as WhiteboardAttributes;
  const store = useStore();
  const theme = useComputedColorScheme("light");
  const canEdit = editor.isEditable;
  const [url, setUrl] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [scene, setScene] = useState<{ elements: BoardElement[]; files: Record<string, BinaryFileLike> } | null>(null);
  const [saving, setSaving] = useState(false);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const dirty = useRef(false);
  const [title, setTitle] = useState(attrs.title || "");
  useEffect(() => setTitle(attrs.title || ""), [attrs.title]);

  useEffect(() => {
    let alive = true;
    if (attrs.attachmentId) {
      attachmentUrl(attrs.attachmentId, "image/svg+xml").then((u) => alive && setUrl(u));
    } else if (attrs.src && /^(https?:|data:|blob:)/.test(attrs.src)) {
      setUrl(attrs.src);
    } else {
      setUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [attrs.attachmentId, attrs.src]);

  const open = useCallback(async () => {
    let loaded = { elements: [] as BoardElement[], files: {} as Record<string, BinaryFileLike> };
    if (url) {
      try {
        loaded = await readBoardSvg(await (await fetch(url)).blob());
      } catch {
        // leeres Board
      }
    }
    dirty.current = false;
    setScene(loaded);
    setOpened(true);
  }, [url]);

  useEffect(() => {
    const s = (editor.storage as any)?.whiteboard;
    if (s?.autoOpenId && s.autoOpenId === attrs.boardId) {
      s.autoOpenId = null;
      void open();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrs.boardId]);

  const close = async () => {
    const api = apiRef.current;
    const v = title.trim();
    if (dirty.current && api && canEdit) {
      const pageId = (editor.storage as any)?.[WHITEBOARD_PAGE_KEY] as string | undefined;
      if (pageId) {
        setSaving(true);
        try {
          const svg = await exportBoardSvg(api.getSceneElements() as any, api.getFiles() as any);
          const file = new File([svg], WHITEBOARD_FILE_NAME, { type: "image/svg+xml" });
          const { meta, src } = await store.addAttachment(pageId, file);
          updateAttributes({ attachmentId: meta.id, src, title: v });
        } catch (e) {
          notifications.show({ color: "red", title: "Whiteboard konnte nicht gespeichert werden", message: errorText(e) });
          setSaving(false);
          return;
        }
        setSaving(false);
      }
    } else if (canEdit && v !== (attrs.title || "")) {
      updateAttributes({ title: v });
    }
    setOpened(false);
    setScene(null);
    apiRef.current = null;
  };

  return (
    <NodeViewWrapper
      className={`${classes.block}${selected ? " ProseMirror-selectednode" : ""}`}
      contentEditable={false}
      data-drag-handle
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header} gap="xs">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconChalkboard size={18} className={classes.icon} />
          <Text fw={600} size="sm" truncate>
            {attrs.title || "Whiteboard"}
          </Text>
        </Group>
        <Button
          size="compact-sm"
          leftSection={<IconArrowsMaximize size={14} />}
          onClick={() => void open()}
          data-whiteboard-interactive
        >
          {canEdit ? "Zeichnen" : "Ansehen"}
        </Button>
      </Group>
      <Box className={classes.preview} onDoubleClick={() => void open()}>
        <WhiteboardPreview
          src={url}
          height={attrs.height || 420}
          theme={theme}
          empty={
            <Text size="sm" c="dimmed">
              Leeres Whiteboard. Zum Zeichnen doppelklicken.
            </Text>
          }
        />
      </Box>

      <Modal
        opened={opened}
        onClose={() => void close()}
        fullScreen
        withCloseButton={false}
        closeOnEscape={false}
        trapFocus={false}
        padding={0}
      >
        <Group justify="space-between" wrap="nowrap" p="xs" gap="sm">
          <Group gap="xs" wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <IconChalkboard size={18} className={classes.icon} />
            <TextInput
              size="xs"
              value={title}
              placeholder="Whiteboard"
              onChange={(e) => setTitle(e.currentTarget.value)}
              readOnly={!canEdit}
              style={{ width: 260, maxWidth: "50vw" }}
              aria-label="Titel"
            />
          </Group>
          <Button
            size="compact-sm"
            variant="default"
            leftSection={<IconDeviceFloppy size={14} />}
            loading={saving}
            onClick={() => void close()}
          >
            {canEdit ? "Speichern & schließen" : "Schließen"}
          </Button>
        </Group>
        <div style={{ height: "calc(100dvh - 50px)" }}>
          {opened && scene && (
            <WhiteboardBoard
              initialElements={scene.elements}
              initialFiles={scene.files as any}
              viewMode={!canEdit}
              theme={theme}
              langCode="de-DE"
              onApi={(api) => {
                apiRef.current = api;
              }}
              onLocalChange={() => {
                dirty.current = true;
              }}
            />
          )}
        </div>
      </Modal>
    </NodeViewWrapper>
  );
}
