// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Mindmap-Block: Ansicht und Bedienung. Die Daten kommen aus einem
 * MindmapStore (Web: live über Yjs, Client-App: Knoten-Attribut).
 *
 * Bedienung (mit Bearbeitungsrecht): Punkt anklicken, Tab = Unterpunkt,
 * Enter = Nachbarpunkt, F2/Doppelklick/Lostippen = Text ändern,
 * Entf = löschen, Leertaste = ein-/ausklappen, Pfeiltasten = wandern,
 * Alt+↑/↓ = verschieben, Ziehen = umhängen, Strg+Z/Strg+Y.
 * Lesende sehen alles live, können schieben, zoomen und lokal einklappen.
 *
 * Nur relative Importe: die Datei wird auch von der Client-App gebaut.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  ActionIcon,
  Avatar,
  ColorSwatch,
  Group,
  Menu,
  Text,
  Tooltip,
  SimpleGrid,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAffiliate,
  IconArrowBackUp,
  IconArrowDown,
  IconArrowForwardUp,
  IconArrowUp,
  IconClipboardText,
  IconDownload,
  IconFileTypeSvg,
  IconFocusCentered,
  IconFold,
  IconMaximize,
  IconMinimize,
  IconPalette,
  IconPencil,
  IconPhotoDown,
  IconRowInsertBottom,
  IconSettings,
  IconSubtask,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import clsx from "clsx";
import { useTranslation } from "react-i18next";
import {
  buildMindmapTree,
  createTopicId,
  isDescendant,
  layoutMindmap,
  MINDMAP_COLORS,
  MINDMAP_ROOT_ID,
  mindmapToLines,
  normalizeLayout,
  orderBetween,
  parseOutline,
  subtreeIds,
  type MindmapAttributes,
  type MindmapBox,
  type MindmapTopic,
  type MindmapTreeNode,
} from "@docmost/editor-ext";
import type { MindmapPeer, MindmapStore } from "./mindmap-store";
import {
  createMeasure,
  downloadBlob,
  levelStyle,
  lineHeight,
  MINDMAP_FONT,
  mindmapToSvg,
  safeFileName,
  svgToPng,
  withAlpha,
} from "./mindmap-render";
import MindmapSettingsModal from "./mindmap-settings-modal";
import classes from "./mindmap.module.css";

type View = { x: number; y: number; k: number };
type DropTarget = { id: string; mode: "child" | "before" | "after" };

const MIN_K = 0.2;
const MAX_K = 2.5;

export type MindmapBlockProps = NodeViewProps & {
  store: MindmapStore;
  canEdit: boolean;
  /** Bild speichern (Client-App: Speichern-Dialog); Standard: Download im Browser */
  onDownload?: (blob: Blob, fileName: string) => void | Promise<void>;
};

export default function MindmapBlock(props: MindmapBlockProps) {
  const { node, editor, updateAttributes, selected, store, canEdit, onDownload } = props;
  const attrs = node.attrs as MindmapAttributes;
  const layoutKind = normalizeLayout(attrs.layout);
  const { t } = useTranslation();

  // ---------- Daten ----------
  const [version, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion((v) => v + 1)), [store]);
  const topics = useMemo(() => store.getTopics(), [store, version]);
  const topicById = useMemo(() => new Map(topics.map((tp) => [tp.id, tp])), [topics]);

  const [localCollapsed, setLocalCollapsed] = useState<Record<string, boolean>>({});
  const isCollapsed = useCallback(
    (tp: MindmapTopic) => (tp.id in localCollapsed ? localCollapsed[tp.id] : !!tp.collapsed),
    [localCollapsed],
  );

  const placeholderRoot = attrs.title || t("Central topic");
  const placeholderTopic = t("New idea");
  const measure = useMemo(
    () => createMeasure((depth) => (depth === 0 ? placeholderRoot : placeholderTopic)),
    [placeholderRoot, placeholderTopic],
  );
  const tree = useMemo(() => buildMindmapTree(topics), [topics]);
  const res = useMemo(
    () => layoutMindmap(tree, layoutKind, measure, isCollapsed),
    [tree, layoutKind, measure, isCollapsed],
  );

  // ---------- Auswahl / Bearbeiten ----------
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const editOrigin = useRef<{ text: string; isNew: boolean } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (selectedId && !tree.byId.has(selectedId)) setSelectedId(null);
    if (editingId && !tree.byId.has(editingId)) setEditingId(null);
  }, [tree, selectedId, editingId]);
  useEffect(() => {
    if (!canEdit) setEditingId(null);
  }, [canEdit]);

  // Anwesenheit
  const [peers, setPeers] = useState<MindmapPeer[]>([]);
  useEffect(() => {
    setPeers(store.getPeers());
    return store.subscribePeers(() => setPeers(store.getPeers()));
  }, [store]);
  useEffect(() => {
    store.setPresence(selectedId || editingId ? { selectedId, editingId } : null);
  }, [store, selectedId, editingId]);
  useEffect(() => () => store.setPresence(null), [store]);

  // Klick außerhalb hebt die Auswahl auf
  useEffect(() => {
    if (!selectedId) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as globalThis.Node | null;
      if (target && wrapRef.current?.contains(target)) return;
      // Menüs/Dialoge des Blocks liegen in einem Portal
      if ((target as HTMLElement | null)?.closest?.("[data-mindmap-portal], .mantine-Menu-dropdown, .mantine-Modal-root")) return;
      setSelectedId(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [selectedId]);

  // ---------- Fläche / Ansicht ----------
  const [size, setSize] = useState({ w: 600, h: attrs.height || 440 });
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const [view, setView] = useState<View>({ x: 300, y: 200, k: 1 });
  const autoFit = useRef(true);
  const fitView = useCallback(() => {
    const { minX, minY, maxX, maxY } = res.bounds;
    if (!Number.isFinite(minX) || size.w < 20) return;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const k = Math.min(1, Math.max(MIN_K, Math.min((size.w - 56) / bw, (size.h - 56) / bh)));
    setView({ k, x: size.w / 2 - (minX + bw / 2) * k, y: size.h / 2 - (minY + bh / 2) * k });
  }, [res.bounds, size.w, size.h]);
  useLayoutEffect(() => {
    if (autoFit.current) fitView();
  }, [fitView]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    autoFit.current = false;
    setView((v) => {
      const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
      const px = cx ?? size.w / 2;
      const py = cy ?? size.h / 2;
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  }, [size.w, size.h]);

  /** Punkt sichtbar machen (nach Anlegen/Wandern) */
  const ensureVisible = useCallback(
    (id: string) => {
      const b = res.byId.get(id);
      if (!b) return;
      setView((v) => {
        const m = 24;
        const left = (b.x - b.w / 2) * v.k + v.x;
        const right = (b.x + b.w / 2) * v.k + v.x;
        const top = (b.y - b.h / 2) * v.k + v.y;
        const bottom = (b.y + b.h / 2) * v.k + v.y;
        let dx = 0;
        let dy = 0;
        if (left < m) dx = m - left;
        else if (right > size.w - m) dx = size.w - m - right;
        if (top < m) dy = m - top;
        else if (bottom > size.h - m) dy = size.h - m - bottom;
        return dx || dy ? { ...v, x: v.x + dx, y: v.y + dy } : v;
      });
    },
    [res.byId, size.w, size.h],
  );
  const pendingVisible = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = pendingVisible.current;
    if (id && res.byId.has(id)) {
      pendingVisible.current = null;
      if (!autoFit.current) ensureVisible(id);
    }
  }, [res, ensureVisible]);

  // ---------- Änderungen ----------
  const focusArea = () => {
    // Nicht das Textfeld eines gerade neu angelegten Punktes verdrängen
    const active = document.activeElement as HTMLElement | null;
    if (active?.tagName === "TEXTAREA" && areaRef.current?.contains(active)) return;
    areaRef.current?.focus({ preventScroll: true });
  };

  const startEdit = useCallback(
    (id: string, initial?: string, isNew = false) => {
      if (!canEdit) return;
      const tp = store.getTopics().find((x) => x.id === id);
      editOrigin.current = { text: tp?.text ?? "", isNew };
      setSelectedId(id);
      setEditingId(id);
      setDraft(initial ?? tp?.text ?? "");
      if (initial !== undefined && tp) store.apply([{ ...tp, text: initial }], [], { mergeKey: `text:${id}` });
      pendingVisible.current = id;
    },
    [canEdit, store],
  );

  const addChild = useCallback(
    (parentId: string) => {
      if (!canEdit) return;
      const parent = tree.byId.get(parentId);
      if (!parent) return;
      const last = parent.children[parent.children.length - 1];
      const tp: MindmapTopic = {
        id: createTopicId(),
        parentId,
        text: "",
        order: orderBetween(last ? last.topic.order : null, null),
      };
      const set: MindmapTopic[] = [tp];
      if (parent.depth > 0 && isCollapsed(parent.topic)) {
        set.push({ ...parent.topic, collapsed: false });
        setLocalCollapsed(({ [parentId]: _, ...rest }) => rest);
      }
      store.apply(set);
      startEdit(tp.id, undefined, true);
    },
    [canEdit, tree, store, startEdit, isCollapsed],
  );

  const addSibling = useCallback(
    (id: string) => {
      if (!canEdit) return;
      const n = tree.byId.get(id);
      if (!n || !n.parent) return addChild(MINDMAP_ROOT_ID);
      const sibs = n.parent.children;
      const i = sibs.indexOf(n);
      const next = sibs[i + 1];
      const tp: MindmapTopic = {
        id: createTopicId(),
        parentId: n.parent.topic.id,
        text: "",
        order: orderBetween(n.topic.order, next ? next.topic.order : null),
      };
      store.apply([tp]);
      startEdit(tp.id, undefined, true);
    },
    [canEdit, tree, store, addChild, startEdit],
  );

  const removeTopic = useCallback(
    (id: string) => {
      if (!canEdit || id === MINDMAP_ROOT_ID) return;
      const n = tree.byId.get(id);
      if (!n) return;
      const sibs = n.parent?.children ?? [];
      const i = sibs.indexOf(n);
      const nextSel = sibs[i + 1] ?? sibs[i - 1] ?? n.parent;
      store.apply([], subtreeIds(tree, id));
      setEditingId(null);
      setSelectedId(nextSel ? nextSel.topic.id : null);
    },
    [canEdit, tree, store],
  );

  const moveSibling = useCallback(
    (id: string, dir: -1 | 1) => {
      if (!canEdit) return;
      const n = tree.byId.get(id);
      if (!n?.parent) return;
      const sibs = n.parent.children;
      const i = sibs.indexOf(n);
      const j = i + dir;
      if (j < 0 || j >= sibs.length) return;
      const other = sibs[j];
      const beyond = sibs[j + dir];
      const order =
        dir < 0
          ? orderBetween(beyond ? beyond.topic.order : null, other.topic.order)
          : orderBetween(other.topic.order, beyond ? beyond.topic.order : null);
      store.apply([{ ...n.topic, order }]);
    },
    [canEdit, tree, store],
  );

  const toggleCollapse = useCallback(
    (id: string) => {
      const n = tree.byId.get(id);
      if (!n || n.depth === 0 || !n.children.length) return;
      const now = isCollapsed(n.topic);
      if (canEdit) {
        setLocalCollapsed(({ [id]: _, ...rest }) => rest);
        store.apply([{ ...n.topic, collapsed: !now }]);
      } else {
        setLocalCollapsed((c) => ({ ...c, [id]: !now }));
      }
    },
    [tree, isCollapsed, canEdit, store],
  );

  const setColor = useCallback(
    (id: string, color: string | null) => {
      const tp = tree.byId.get(id)?.topic;
      if (!tp || !canEdit) return;
      const { color: _old, ...rest } = tp;
      store.apply([color ? { ...rest, color } : rest]);
    },
    [tree, canEdit, store],
  );

  const reparent = useCallback(
    (id: string, target: DropTarget) => {
      if (!canEdit) return;
      const n = tree.byId.get(id);
      const tn = tree.byId.get(target.id);
      if (!n || !tn || id === target.id || isDescendant(tree, target.id, id)) return;
      let parentId: string;
      let order: number;
      if (target.mode === "child" || !tn.parent) {
        parentId = tn.topic.id;
        const kids = tn.children.filter((c) => c.topic.id !== id);
        const last = kids[kids.length - 1];
        order = orderBetween(last ? last.topic.order : null, null);
      } else {
        parentId = tn.parent.topic.id;
        const sibs = tn.parent.children.filter((c) => c.topic.id !== id);
        const i = sibs.indexOf(tn);
        if (target.mode === "before") {
          const prev = sibs[i - 1];
          order = orderBetween(prev ? prev.topic.order : null, tn.topic.order);
        } else {
          const next = sibs[i + 1];
          order = orderBetween(tn.topic.order, next ? next.topic.order : null);
        }
      }
      const set: MindmapTopic[] = [{ ...n.topic, parentId, order }];
      if (target.mode === "child" && tn.depth > 0 && isCollapsed(tn.topic)) set.push({ ...tn.topic, collapsed: false });
      store.apply(set);
      setSelectedId(id);
    },
    [canEdit, tree, store, isCollapsed],
  );

  const addOutline = useCallback(
    (text: string, parentId: string) => {
      const parent = tree.byId.get(parentId) ?? tree.root;
      const last = parent.children[parent.children.length - 1];
      const start = last ? Math.floor(last.topic.order) + 1 : 0;
      const list = parseOutline(text, parent.topic.id, start);
      if (!list.length) return 0;
      const set = [...list];
      if (parent.depth > 0 && isCollapsed(parent.topic)) set.push({ ...parent.topic, collapsed: false });
      store.apply(set);
      return list.length;
    },
    [tree, store, isCollapsed],
  );

  // ---------- Text bearbeiten ----------
  const finishEdit = useCallback(
    (mode: "commit" | "cancel") => {
      const id = editingId;
      if (!id) return;
      const origin = editOrigin.current;
      const tp = store.getTopics().find((x) => x.id === id);
      setEditingId(null);
      editOrigin.current = null;
      if (!tp) return;
      const text = mode === "cancel" ? origin?.text ?? tp.text : draft;
      if (origin?.isNew && !text.trim()) {
        store.apply([], [id]);
        const parentId = tp.parentId;
        setSelectedId(parentId && tree.byId.has(parentId) ? parentId : null);
      } else if (text !== tp.text) {
        store.apply([{ ...tp, text }], [], { mergeKey: `text:${id}` });
      }
      requestAnimationFrame(focusArea);
    },
    [editingId, draft, store, tree],
  );

  useLayoutEffect(() => {
    if (!editingId) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    const len = ta.value.length;
    ta.setSelectionRange(len, len);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  const onDraftChange = (value: string) => {
    setDraft(value);
    const tp = editingId ? store.getTopics().find((x) => x.id === editingId) : null;
    if (tp) store.apply([{ ...tp, text: value }], [], { mergeKey: `text:${tp.id}` });
  };

  // Neu eingefügter Block: gleich das zentrale Thema benennen
  useEffect(() => {
    const s = (editor.storage as any)?.mindmap;
    if (canEdit && s?.autoEditId && s.autoEditId === attrs.mapId) {
      s.autoEditId = null;
      setTimeout(() => startEdit(MINDMAP_ROOT_ID), 30);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrs.mapId, canEdit]);

  // ---------- Tastatur ----------
  const navigate = useCallback(
    (key: string) => {
      const cur = selectedId ? res.byId.get(selectedId) : null;
      if (!cur) {
        setSelectedId(MINDMAP_ROOT_ID);
        return;
      }
      const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
      if (!dir) return;
      let best: MindmapBox | null = null;
      let bestScore = Infinity;
      for (const b of res.boxes) {
        if (b.id === cur.id) continue;
        const dx = b.x - cur.x;
        const dy = b.y - cur.y;
        const along = dx * dir[0] + dy * dir[1];
        if (along <= 4) continue;
        const across = Math.abs(dx * dir[1] - dy * dir[0]);
        const score = along + across * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = b;
        }
      }
      if (best) {
        setSelectedId(best.id);
        pendingVisible.current = best.id;
        ensureVisible(best.id);
      }
    },
    [selectedId, res, ensureVisible],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editingId) return;
    const mod = e.ctrlKey || e.metaKey;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (mod && !e.altKey && (e.key === "z" || e.key === "Z")) {
      if (!canEdit) return;
      handled();
      if (e.shiftKey) store.redo();
      else store.undo();
      return;
    }
    if (mod && (e.key === "y" || e.key === "Y")) {
      if (!canEdit) return;
      handled();
      store.redo();
      return;
    }
    if (e.key.startsWith("Arrow")) {
      handled();
      if (e.altKey && selectedId && canEdit) {
        if (layoutKind === "down") {
          if (e.key === "ArrowLeft") moveSibling(selectedId, -1);
          if (e.key === "ArrowRight") moveSibling(selectedId, 1);
        } else {
          if (e.key === "ArrowUp") moveSibling(selectedId, -1);
          if (e.key === "ArrowDown") moveSibling(selectedId, 1);
        }
        return;
      }
      navigate(e.key);
      return;
    }
    if (e.key === "Escape") {
      if (selectedId) {
        handled();
        setSelectedId(null);
      }
      return;
    }
    if (!selectedId) return;
    if (e.key === " ") {
      handled();
      toggleCollapse(selectedId);
      return;
    }
    if (!canEdit) return;
    if (e.key === "Tab") {
      handled();
      addChild(selectedId);
    } else if (e.key === "Enter") {
      handled();
      addSibling(selectedId);
    } else if (e.key === "F2") {
      handled();
      startEdit(selectedId);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      handled();
      removeTopic(selectedId);
    } else if (e.key.length === 1 && !mod && !e.altKey) {
      handled();
      startEdit(selectedId, e.key);
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editingId || !canEdit) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    e.preventDefault();
    e.stopPropagation();
    addOutline(text, selectedId ?? MINDMAP_ROOT_ID);
  };

  // ---------- Zeiger: verschieben, ziehen, zoomen ----------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "pan"; startX: number; startY: number; view: View; moved: boolean }
    | { kind: "node"; id: string; startX: number; startY: number; moved: boolean }
    | { kind: "pinch"; dist: number; view: View; cx: number; cy: number }
    | null
  >(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; target: DropTarget | null } | null>(null);

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const rect = areaRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const toWorld = (p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k });

  const findDrop = (wx: number, wy: number, dragId: string): DropTarget | null => {
    const skip = new Set(subtreeIds(tree, dragId));
    for (const b of res.boxes) {
      if (skip.has(b.id)) continue;
      const pad = 8;
      if (Math.abs(wx - b.x) > b.w / 2 + pad || Math.abs(wy - b.y) > b.h / 2 + pad) continue;
      if (b.depth === 0) return { id: b.id, mode: "child" };
      const rel = layoutKind === "down" ? (wx - (b.x - b.w / 2)) / b.w : (wy - (b.y - b.h / 2)) / b.h;
      return { id: b.id, mode: rel < 0.28 ? "before" : rel > 0.72 ? "after" : "child" };
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("textarea, button")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    focusArea();
    const p = toLocal(e);
    pointers.current.set(e.pointerId, p);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        kind: "pinch",
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        view,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
      setDrag(null);
      return;
    }
    const nodeEl = (e.target as Element).closest?.("[data-topic-id]") as Element | null;
    const toggleEl = (e.target as Element).closest?.("[data-toggle-id]") as Element | null;
    if (toggleEl) {
      toggleCollapse(toggleEl.getAttribute("data-toggle-id")!);
      gesture.current = null;
      return;
    }
    if (nodeEl) {
      const id = nodeEl.getAttribute("data-topic-id")!;
      if (editingId && editingId !== id) finishEdit("commit");
      setSelectedId(id);
      gesture.current = { kind: "node", id, startX: p.x, startY: p.y, moved: false };
      return;
    }
    if (editingId) finishEdit("commit");
    gesture.current = { kind: "pan", startX: p.x, startY: p.y, view, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = toLocal(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const k = Math.min(MAX_K, Math.max(MIN_K, (g.view.k * dist) / g.dist));
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      autoFit.current = false;
      setView({ k, x: cx - ((g.cx - g.view.x) / g.view.k) * k, y: cy - ((g.cy - g.view.y) / g.view.k) * k });
      return;
    }
    const dx = p.x - g.startX;
    const dy = p.y - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true;
    if (g.kind === "pan") {
      autoFit.current = false;
      setView({ ...g.view, x: g.view.x + dx, y: g.view.y + dy });
    } else if (g.kind === "node") {
      if (!canEdit || g.id === MINDMAP_ROOT_ID || editingId === g.id) {
        // Lesende/zentrales Thema: Ziehen schiebt die Fläche
        gesture.current = { kind: "pan", startX: g.startX, startY: g.startY, view, moved: true };
        return;
      }
      const w = toWorld(p);
      setDrag({ id: g.id, x: w.x, y: w.y, target: findDrop(w.x, w.y, g.id) });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.kind === "pinch") {
      if (pointers.current.size < 2) gesture.current = null;
      return;
    }
    gesture.current = null;
    if (!g) return;
    if (g.kind === "pan" && !g.moved) setSelectedId(null);
    if (g.kind === "node" && drag && drag.id === g.id) {
      if (drag.target) reparent(drag.id, drag.target);
    }
    setDrag(null);
  };

  // Mausrad: Strg = zoomen, im Vollbild ohne Strg = schieben
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const isFull = document.fullscreenElement === wrapRef.current;
      if (!(e.ctrlKey || e.metaKey) && !isFull) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * 0.0022), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        autoFit.current = false;
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // ---------- Export ----------
  const title = attrs.title || tree.root.topic.text.trim() || t("Mind map");
  const save = async (blob: Blob, ext: string) => {
    const name = `${safeFileName(title)}.${ext}`;
    if (onDownload) await onDownload(blob, name);
    else downloadBlob(blob, name);
  };
  const exportRes = useMemo(
    () => layoutMindmap(tree, layoutKind, measure, () => false),
    [tree, layoutKind, measure],
  );
  const downloadPng = async () => {
    const svg = mindmapToSvg(exportRes, attrs.title || "");
    await save(await svgToPng(svg), "png");
  };
  const downloadSvg = async () => {
    const svg = mindmapToSvg(exportRes, attrs.title || "");
    await save(new Blob([svg], { type: "image/svg+xml" }), "svg");
  };
  const copyOutline = async () => {
    const text = mindmapToLines(topics, placeholderRoot).join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Zwischenablage nicht erlaubt
    }
  };

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    else wrapRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const [settingsOpen, setSettingsOpen] = useState(false);

  // ---------- Darstellung ----------
  const selNode: MindmapTreeNode | null = selectedId ? tree.byId.get(selectedId) ?? null : null;
  const editingBox = editingId ? res.byId.get(editingId) : null;
  const peerBySelection = useMemo(() => {
    const m = new Map<string, MindmapPeer[]>();
    for (const p of peers) {
      const id = p.editingId || p.selectedId;
      if (!id) continue;
      if (!m.has(id)) m.set(id, []);
      m.get(id)!.push(p);
    }
    return m;
  }, [peers]);
  const uniquePeers = useMemo(() => {
    const seen = new Set<string>();
    return peers.filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true)));
  }, [peers]);

  const height = full ? undefined : Math.max(240, attrs.height || 440);
  const dropBox = drag?.target ? res.byId.get(drag.target.id) : null;
  const dragSet = useMemo(() => (drag ? new Set(subtreeIds(tree, drag.id)) : null), [drag?.id, tree]);

  const renderBox = (b: MindmapBox) => {
    const st = levelStyle(b.depth);
    const x = b.x - b.w / 2;
    const y = b.y - b.h / 2;
    const isSel = b.id === selectedId;
    const isEditing = b.id === editingId;
    const tp = topicById.get(b.id);
    const empty = !tp?.text.trim();
    const lh = lineHeight(st.size);
    const fill =
      b.depth === 0
        ? "var(--lt4-mm-root)"
        : b.depth === 1
          ? withAlpha(b.color, 0.16)
          : "var(--mantine-color-body)";
    const stroke = b.depth === 0 ? "var(--lt4-mm-root)" : b.color;
    const peerList = peerBySelection.get(b.id);
    const faded = dragSet?.has(b.id);
    return (
      <g key={b.id} data-topic-id={b.id} className={classes.topic} opacity={faded ? 0.35 : 1}>
        {b.depth === 1 && <rect x={x} y={y} width={b.w} height={b.h} rx={st.radius} fill="var(--mantine-color-body)" />}
        <rect
          x={x}
          y={y}
          width={b.w}
          height={b.h}
          rx={st.radius}
          fill={fill}
          stroke={stroke}
          strokeWidth={b.depth === 1 ? 2 : 1.5}
        />
        {peerList && (
          <>
            <rect
              x={x - 4}
              y={y - 4}
              width={b.w + 8}
              height={b.h + 8}
              rx={st.radius + 4}
              fill="none"
              stroke={peerList[0].color}
              strokeWidth={2}
              strokeDasharray={peerList[0].editingId ? "5 3" : undefined}
            />
            <g transform={`translate(${x - 4},${y - 22})`} pointerEvents="none">
              <rect
                width={Math.min(180, 12 + 7 * peerLabel(peerList, t).length)}
                height={17}
                rx={4}
                fill={peerList[0].color}
              />
              <text x={6} y={12.5} fontSize={11} fontWeight={600} fill={readableOn(peerList[0].color)}>
                {peerLabel(peerList, t)}
              </text>
            </g>
          </>
        )}
        {isSel && (
          <rect
            x={x - 3.5}
            y={y - 3.5}
            width={b.w + 7}
            height={b.h + 7}
            rx={st.radius + 3}
            fill="none"
            stroke="var(--mantine-primary-color-filled)"
            strokeWidth={2.5}
          />
        )}
        {!isEditing &&
          b.lines.map((line, i) => (
            <text
              key={i}
              x={b.x}
              y={y + st.padY + lh * i + lh / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={st.size}
              fontWeight={st.weight}
              fill={b.depth === 0 ? "var(--lt4-mm-root-text)" : "var(--mantine-color-text)"}
              opacity={empty ? 0.55 : 1}
              fontStyle={empty && b.depth > 0 ? "italic" : undefined}
            >
              {line}
            </text>
          ))}
        {b.depth > 0 && b.hasChildren && (b.hidden > 0 || isSel) && (
          <g
            data-toggle-id={b.id}
            className={classes.toggle}
            transform={
              layoutKind === "down"
                ? `translate(${b.x},${y + b.h + 11})`
                : `translate(${b.side === 1 ? x + b.w + 11 : x - 11},${b.y})`
            }
          >
            <circle r={9.5} fill="var(--mantine-color-body)" stroke={b.color} strokeWidth={1.5} />
            {b.hidden > 0 ? (
              <text textAnchor="middle" dominantBaseline="central" fontSize={b.hidden > 99 ? 8 : 10} fontWeight={700} fill={b.color}>
                {b.hidden > 99 ? "99+" : b.hidden}
              </text>
            ) : (
              <path d="M-4,0 H4" stroke={b.color} strokeWidth={2} strokeLinecap="round" />
            )}
          </g>
        )}
      </g>
    );
  };

  const btn = (label: string, icon: React.ReactNode, onClick: () => void, disabled = false, color = "gray") => (
    <Tooltip label={label} withArrow withinPortal={!full}>
      <ActionIcon variant="subtle" color={color} onClick={onClick} disabled={disabled} aria-label={label}>
        {icon}
      </ActionIcon>
    </Tooltip>
  );

  return (
    <NodeViewWrapper
      ref={wrapRef}
      className={clsx(classes.wrapper, selected && canEdit && classes.selected, full && classes.full)}
      contentEditable={false}
      data-map-id={attrs.mapId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconAffiliate size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Mind map")}
          </Text>
          {store.live && uniquePeers.length > 0 && (
            <Tooltip.Group openDelay={200}>
              <Avatar.Group spacing={6}>
                {uniquePeers.slice(0, 5).map((p) => (
                  <Tooltip key={p.clientId} label={p.name} withArrow withinPortal={!full}>
                    <Avatar size={24} radius="xl" src={p.avatarUrl ?? undefined} style={{ outline: `2px solid ${p.color}` }}>
                      {p.name.slice(0, 1).toUpperCase()}
                    </Avatar>
                  </Tooltip>
                ))}
                {uniquePeers.length > 5 && (
                  <Avatar size={24} radius="xl">
                    +{uniquePeers.length - 5}
                  </Avatar>
                )}
              </Avatar.Group>
            </Tooltip.Group>
          )}
        </Group>
        <Group gap={2} wrap="nowrap" data-mindmap-interactive>
          {canEdit && (
            <>
              {btn(t("Undo"), <IconArrowBackUp size={18} />, () => store.undo(), !store.canUndo())}
              {btn(t("Redo"), <IconArrowForwardUp size={18} />, () => store.redo(), !store.canRedo())}
            </>
          )}
          {btn(t("Fit to view"), <IconFocusCentered size={18} />, () => {
            autoFit.current = true;
            fitView();
          })}
          {btn(t("Zoom in"), <span className={classes.zoomText}>+</span>, () => zoomAt(1.25))}
          {btn(t("Zoom out"), <span className={classes.zoomText}>−</span>, () => zoomAt(0.8))}
          <Menu position="bottom-end" withinPortal={!full} shadow="md">
            <Menu.Target>
              <Tooltip label={t("Export")} withArrow withinPortal={!full}>
                <ActionIcon variant="subtle" color="gray" aria-label={t("Export")}>
                  <IconDownload size={18} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown data-mindmap-portal>
              <Menu.Item leftSection={<IconPhotoDown size={16} />} onClick={() => void downloadPng()}>
                {t("Download as PNG")}
              </Menu.Item>
              <Menu.Item leftSection={<IconFileTypeSvg size={16} />} onClick={() => void downloadSvg()}>
                {t("Download as SVG")}
              </Menu.Item>
              <Menu.Item leftSection={<IconClipboardText size={16} />} onClick={() => void copyOutline()}>
                {t("Copy as outline")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          {btn(full ? t("Exit full screen") : t("Full screen"), full ? <IconMinimize size={18} /> : <IconMaximize size={18} />, toggleFull)}
          {canEdit && btn(t("Mind map settings"), <IconSettings size={18} />, () => setSettingsOpen(true))}
        </Group>
      </Group>

      {canEdit && (
        <Group gap={4} wrap="wrap" className={classes.toolbar} data-mindmap-interactive>
          {btn(t("Add sub-idea (Tab)"), <IconSubtask size={18} />, () => addChild(selectedId ?? MINDMAP_ROOT_ID))}
          {btn(t("Add idea below (Enter)"), <IconRowInsertBottom size={18} />, () => selectedId && addSibling(selectedId), !selectedId)}
          {btn(t("Edit text (F2)"), <IconPencil size={18} />, () => selectedId && startEdit(selectedId), !selectedId)}
          <Menu position="bottom-start" withinPortal={!full} shadow="md" disabled={!selectedId}>
            <Menu.Target>
              <Tooltip label={t("Color")} withArrow withinPortal={!full}>
                <ActionIcon variant="subtle" color="gray" disabled={!selectedId} aria-label={t("Color")}>
                  <IconPalette size={18} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown data-mindmap-portal>
              <SimpleGrid cols={5} spacing={6} p={6}>
                {MINDMAP_COLORS.map((c) => (
                  <UnstyledButton key={c} onClick={() => selectedId && setColor(selectedId, c)} aria-label={c}>
                    <ColorSwatch color={c} size={22} />
                  </UnstyledButton>
                ))}
              </SimpleGrid>
              <Menu.Item leftSection={<IconX size={14} />} onClick={() => selectedId && setColor(selectedId, null)}>
                {t("Automatic color")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          {btn(
            t("Collapse or expand (Space)"),
            <IconFold size={18} />,
            () => selectedId && toggleCollapse(selectedId),
            !selNode || selNode.depth === 0 || !selNode.children.length,
          )}
          {btn(
            layoutKind === "down" ? t("Move left (Alt+←)") : t("Move up (Alt+↑)"),
            <IconArrowUp size={18} style={layoutKind === "down" ? { transform: "rotate(-90deg)" } : undefined} />,
            () => selectedId && moveSibling(selectedId, -1),
            !selNode?.parent,
          )}
          {btn(
            layoutKind === "down" ? t("Move right (Alt+→)") : t("Move down (Alt+↓)"),
            <IconArrowDown size={18} style={layoutKind === "down" ? { transform: "rotate(-90deg)" } : undefined} />,
            () => selectedId && moveSibling(selectedId, 1),
            !selNode?.parent,
          )}
          {btn(t("Delete (Del)"), <IconTrash size={18} />, () => selectedId && removeTopic(selectedId), !selNode?.parent, "red")}
          <Text size="xs" c="dimmed" className={classes.hint}>
            {selectedId
              ? t("Tab: sub-idea · Enter: next idea · type to rename · drag to move")
              : t("Click an idea to select it")}
          </Text>
        </Group>
      )}

      <div
        ref={areaRef}
        className={classes.area}
        style={{ height }}
        tabIndex={0}
        data-mindmap-interactive
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          const el = (e.target as Element).closest?.("[data-topic-id]");
          if (el && canEdit) startEdit(el.getAttribute("data-topic-id")!);
        }}
        role="application"
        aria-label={t("Mind map")}
      >
        <svg className={classes.svg} width="100%" height="100%" style={{ fontFamily: MINDMAP_FONT }}>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {res.edges.map((e) => (
              <path
                key={`${e.from}-${e.to}`}
                d={e.d}
                fill="none"
                stroke={e.color}
                strokeWidth={e.depth <= 1 ? 3 : e.depth === 2 ? 2 : 1.5}
                strokeLinecap="round"
                opacity={dragSet?.has(e.to) ? 0.3 : 1}
              />
            ))}
            {res.boxes.map(renderBox)}
            {drag && dropBox && <DropIndicator box={dropBox} mode={drag.target!.mode} vertical={layoutKind === "down"} />}
            {drag && (
              <g transform={`translate(${drag.x},${drag.y})`} pointerEvents="none" opacity={0.85}>
                <rect x={-60} y={-14} width={120} height={28} rx={8} fill="var(--mantine-color-body)" stroke="var(--mantine-primary-color-filled)" strokeWidth={1.5} />
                <text textAnchor="middle" dominantBaseline="central" fontSize={13} fill="var(--mantine-color-text)">
                  {truncate(topicById.get(drag.id)?.text || placeholderTopic, 16)}
                </text>
              </g>
            )}
          </g>
        </svg>
        {editingBox && (
          <div
            className={classes.editLayer}
            style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.k})` }}
          >
            <textarea
              ref={textareaRef}
              className={classes.editor}
              value={draft}
              placeholder={editingBox.depth === 0 ? placeholderRoot : placeholderTopic}
              rows={1}
              style={{
                left: editingBox.x - Math.max(editingBox.w, 120) / 2,
                top: editingBox.y - editingBox.h / 2,
                width: Math.max(editingBox.w, 120),
                height: editingBox.h,
                fontSize: levelStyle(editingBox.depth).size,
                fontWeight: levelStyle(editingBox.depth).weight,
                lineHeight: `${lineHeight(levelStyle(editingBox.depth).size)}px`,
                padding: `${levelStyle(editingBox.depth).padY}px ${levelStyle(editingBox.depth).padX}px`,
                color: editingBox.depth === 0 ? "var(--lt4-mm-root-text)" : "var(--mantine-color-text)",
                fontFamily: MINDMAP_FONT,
              }}
              onChange={(e) => onDraftChange(e.currentTarget.value)}
              onBlur={() => finishEdit("commit")}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  finishEdit("commit");
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  finishEdit("cancel");
                } else if (e.key === "Tab") {
                  e.preventDefault();
                  const id = editingId!;
                  const hasText = !!draft.trim();
                  finishEdit("commit");
                  if (hasText) setTimeout(() => addChild(id), 0);
                }
              }}
            />
          </div>
        )}
        {!canEdit && topics.length <= 1 && !topics[0]?.text && (
          <Text size="sm" c="dimmed" className={classes.emptyHint}>
            {t("This mind map is still empty.")}
          </Text>
        )}
      </div>

      {settingsOpen && (
        <MindmapSettingsModal
          opened={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          attrs={attrs}
          inFullscreen={full}
          onSave={(patch) => updateAttributes(patch)}
          onAddOutline={(text) => addOutline(text, selectedId ?? MINDMAP_ROOT_ID)}
          selectedText={selNode ? selNode.topic.text || placeholderTopic : null}
        />
      )}
    </NodeViewWrapper>
  );
}

function DropIndicator({ box, mode, vertical }: { box: MindmapBox; mode: DropTarget["mode"]; vertical: boolean }) {
  const st = levelStyle(box.depth);
  const x = box.x - box.w / 2;
  const y = box.y - box.h / 2;
  if (mode === "child") {
    return (
      <rect
        x={x - 5}
        y={y - 5}
        width={box.w + 10}
        height={box.h + 10}
        rx={st.radius + 5}
        fill="none"
        stroke="var(--mantine-primary-color-filled)"
        strokeWidth={3}
        pointerEvents="none"
      />
    );
  }
  if (vertical) {
    const lx = mode === "before" ? x - 8 : x + box.w + 8;
    return <path d={`M${lx},${y - 4} V${y + box.h + 4}`} stroke="var(--mantine-primary-color-filled)" strokeWidth={3} strokeLinecap="round" pointerEvents="none" />;
  }
  const ly = mode === "before" ? y - 7 : y + box.h + 7;
  return <path d={`M${x - 4},${ly} H${x + box.w + 4}`} stroke="var(--mantine-primary-color-filled)" strokeWidth={3} strokeLinecap="round" pointerEvents="none" />;
}

function peerLabel(list: MindmapPeer[], t: (k: string) => string) {
  const first = list[0];
  const name = first.name.split(" ")[0];
  const more = list.length > 1 ? ` +${list.length - 1}` : "";
  return first.editingId ? `${name}${more} ${t("is typing…")}` : `${name}${more}`;
}

function truncate(s: string, n: number) {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}

/** Schwarz oder Weiß, je nachdem was auf der Farbe besser lesbar ist */
function readableOn(color: string) {
  const m = /^#?([0-9a-f]{6})/i.exec(color);
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#1a1b1e" : "#fff";
}
