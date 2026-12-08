// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenkern des Mindmap-Blocks: Datenmodell, Baum aus der flachen
 * Punkteliste (robust gegen Waisen und Kreise, die bei gleichzeitigem
 * Bearbeiten entstehen können), Anordnung (Mindmap, nach rechts,
 * Organigramm), Gliederung als Text hin und zurück.
 *
 * Ohne DOM: läuft im Browser, in der Client-App und auf dem Server (Export).
 */

export type MindmapLayout = 'map' | 'right' | 'down';

export type MindmapTopic = {
  id: string;
  /** null nur beim zentralen Thema */
  parentId: string | null;
  text: string;
  /** Reihenfolge unter Geschwistern (aufsteigend) */
  order: number;
  /** eigene Farbe (gilt auch für Unterpunkte), sonst Farbe des Asts */
  color?: string | null;
  collapsed?: boolean;
};

export const MINDMAP_ROOT_ID = 'root';
export const MINDMAP_DEFAULT_HEIGHT = 440;
export const MINDMAP_MIN_HEIGHT = 240;
export const MINDMAP_MAX_HEIGHT = 1200;

/** Ast-Farben (gut lesbar hell und dunkel) */
export const MINDMAP_COLORS = [
  '#228be6',
  '#fa5252',
  '#40c057',
  '#fd7e14',
  '#be4bdb',
  '#15aabf',
  '#fab005',
  '#e64980',
  '#7950f2',
  '#82c91e',
];

export function createMindmapId(): string {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Kurze ID für einen Punkt */
export function createTopicId(): string {
  return createMindmapId().replace(/-/g, '').slice(0, 12);
}

export function defaultMindmapTopics(text = ''): MindmapTopic[] {
  return [{ id: MINDMAP_ROOT_ID, parentId: null, text, order: 0 }];
}

export function normalizeLayout(v: any): MindmapLayout {
  return v === 'right' || v === 'down' ? v : 'map';
}

/** Punkteliste aus beliebigem (evtl. fremdem/kaputtem) Wert */
export function normalizeTopics(raw: any): MindmapTopic[] {
  const list: MindmapTopic[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw)) {
    for (const t of raw) {
      if (!t || typeof t !== 'object') continue;
      const id = typeof t.id === 'string' && t.id ? t.id : null;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      list.push({
        id,
        parentId: id === MINDMAP_ROOT_ID ? null : typeof t.parentId === 'string' ? t.parentId : MINDMAP_ROOT_ID,
        text: typeof t.text === 'string' ? t.text.slice(0, 2000) : '',
        order: Number.isFinite(t.order) ? Number(t.order) : 0,
        ...(typeof t.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(t.color) ? { color: t.color } : {}),
        ...(t.collapsed ? { collapsed: true } : {}),
      });
    }
  }
  if (!seen.has(MINDMAP_ROOT_ID)) list.unshift(...defaultMindmapTopics());
  return list;
}

/** Stabil sortiert (für Vergleiche und Speicherung) */
export function sortTopics(list: MindmapTopic[]): MindmapTopic[] {
  return [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function sameTopics(a: MindmapTopic[], b: MindmapTopic[]): boolean {
  return JSON.stringify(sortTopics(normalizeTopics(a))) === JSON.stringify(sortTopics(normalizeTopics(b)));
}

// ---------- Baum ----------

export type MindmapTreeNode = {
  topic: MindmapTopic;
  children: MindmapTreeNode[];
  parent: MindmapTreeNode | null;
  depth: number;
  /** Farbe des Asts (geerbt oder eigene) */
  color: string;
};

export type MindmapTree = {
  root: MindmapTreeNode;
  byId: Map<string, MindmapTreeNode>;
};

const byOrder = (a: MindmapTopic, b: MindmapTopic) =>
  a.order !== b.order ? a.order - b.order : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/**
 * Baum bauen. Punkte ohne vorhandenen Elternpunkt und Punkte in einem Kreis
 * hängen am zentralen Thema, damit nach gleichzeitigem Löschen/Verschieben
 * nichts verschwindet.
 */
export function buildMindmapTree(rawTopics: MindmapTopic[]): MindmapTree {
  const topics = normalizeTopics(rawTopics);
  const map = new Map(topics.map((t) => [t.id, t]));
  const parentOf = (t: MindmapTopic): string | null => {
    if (t.id === MINDMAP_ROOT_ID) return null;
    return t.parentId && map.has(t.parentId) && t.parentId !== t.id ? t.parentId : MINDMAP_ROOT_ID;
  };
  // Kreise auflösen
  const effectiveParent = new Map<string, string | null>();
  for (const t of topics) effectiveParent.set(t.id, parentOf(t));
  for (const t of topics) {
    const visited = new Set<string>([t.id]);
    let cur = effectiveParent.get(t.id) ?? null;
    while (cur && cur !== MINDMAP_ROOT_ID) {
      if (visited.has(cur)) {
        effectiveParent.set(t.id, MINDMAP_ROOT_ID);
        break;
      }
      visited.add(cur);
      cur = effectiveParent.get(cur) ?? null;
    }
  }
  const childLists = new Map<string, MindmapTopic[]>();
  for (const t of topics) {
    const p = effectiveParent.get(t.id);
    if (!p) continue;
    if (!childLists.has(p)) childLists.set(p, []);
    childLists.get(p)!.push(t);
  }
  const byId = new Map<string, MindmapTreeNode>();
  const make = (t: MindmapTopic, parent: MindmapTreeNode | null, depth: number, inherited: string, index: number) => {
    const color =
      t.color || (depth === 1 ? MINDMAP_COLORS[index % MINDMAP_COLORS.length] : depth === 0 ? '#495057' : inherited);
    const node: MindmapTreeNode = { topic: t, children: [], parent, depth, color };
    byId.set(t.id, node);
    const kids = (childLists.get(t.id) ?? []).sort(byOrder);
    node.children = kids.map((k, i) => make(k, node, depth + 1, color, i));
    return node;
  };
  const root = make(map.get(MINDMAP_ROOT_ID)!, null, 0, '#495057', 0);
  return { root, byId };
}

export function isDescendant(tree: MindmapTree, id: string, ancestorId: string): boolean {
  let cur = tree.byId.get(id)?.parent ?? null;
  while (cur) {
    if (cur.topic.id === ancestorId) return true;
    cur = cur.parent;
  }
  return false;
}

/** IDs des Punktes und aller Unterpunkte */
export function subtreeIds(tree: MindmapTree, id: string): string[] {
  const out: string[] = [];
  const walk = (n: MindmapTreeNode) => {
    out.push(n.topic.id);
    n.children.forEach(walk);
  };
  const start = tree.byId.get(id);
  if (start) walk(start);
  return out;
}

export function countDescendants(n: MindmapTreeNode): number {
  return n.children.reduce((s, c) => s + 1 + countDescendants(c), 0);
}

/** order-Wert zwischen zwei Geschwistern (null = Anfang/Ende) */
export function orderBetween(before: number | null, after: number | null): number {
  if (before == null && after == null) return 0;
  if (before == null) return (after as number) - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

// ---------- Anordnung ----------

export type MindmapMeasure = (text: string, depth: number) => { w: number; h: number; lines: string[] };

export type MindmapBox = {
  id: string;
  /** Mittelpunkt */
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  color: string;
  lines: string[];
  side: 1 | -1;
  /** Anzahl eingeklappter Unterpunkte (0 = nichts eingeklappt) */
  hidden: number;
  hasChildren: boolean;
};

export type MindmapEdge = { from: string; to: string; color: string; d: string; depth: number };

export type MindmapLayoutResult = {
  boxes: MindmapBox[];
  byId: Map<string, MindmapBox>;
  edges: MindmapEdge[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

const H_GAP = 56;
const V_GAP_TOP = 22;
const V_GAP = 12;
const DOWN_LEVEL_GAP = 54;
const DOWN_SIBLING_GAP = 18;

/**
 * Punkte anordnen. isCollapsed entscheidet, ob Unterpunkte gezeigt werden
 * (Lesende können lokal einklappen, ohne das Dokument zu ändern).
 */
export function layoutMindmap(
  tree: MindmapTree,
  layout: MindmapLayout,
  measure: MindmapMeasure,
  isCollapsed: (t: MindmapTopic) => boolean = (t) => !!t.collapsed,
): MindmapLayoutResult {
  const sizes = new Map<string, { w: number; h: number; lines: string[] }>();
  const visibleKids = (n: MindmapTreeNode) => (n.depth > 0 && isCollapsed(n.topic) ? [] : n.children);
  const sizeOf = (n: MindmapTreeNode) => {
    let s = sizes.get(n.topic.id);
    if (!s) {
      s = measure(n.topic.text, n.depth);
      sizes.set(n.topic.id, s);
    }
    return s;
  };
  const vertical = layout === 'down';
  // Ausdehnung quer zur Wachstumsrichtung
  const extent = new Map<string, number>();
  const crossOf = (n: MindmapTreeNode) => (vertical ? sizeOf(n).w : sizeOf(n).h);
  const gapAt = (depth: number) => (vertical ? DOWN_SIBLING_GAP : depth <= 1 ? V_GAP_TOP : V_GAP);
  const calc = (n: MindmapTreeNode): number => {
    const kids = visibleKids(n);
    const own = crossOf(n);
    let total = 0;
    kids.forEach((k, i) => {
      total += calc(k) + (i ? gapAt(k.depth) : 0);
    });
    const e = Math.max(own, total);
    extent.set(n.topic.id, e);
    return e;
  };

  const boxes: MindmapBox[] = [];
  const byId = new Map<string, MindmapBox>();
  const edges: MindmapEdge[] = [];

  const addBox = (n: MindmapTreeNode, x: number, y: number, side: 1 | -1) => {
    const s = sizeOf(n);
    const hidden = n.depth > 0 && isCollapsed(n.topic) ? countDescendants(n) : 0;
    const box: MindmapBox = {
      id: n.topic.id,
      x,
      y,
      w: s.w,
      h: s.h,
      depth: n.depth,
      color: n.color,
      lines: s.lines,
      side,
      hidden,
      hasChildren: n.children.length > 0,
    };
    boxes.push(box);
    byId.set(box.id, box);
    return box;
  };

  const edgeH = (p: MindmapBox, c: MindmapBox, dir: 1 | -1, color: string) => {
    const x1 = p.depth === 0 ? p.x + (dir * p.w) / 2 - dir * 6 : p.x + (dir * p.w) / 2;
    const y1 = p.y;
    const x2 = c.x - (dir * c.w) / 2;
    const y2 = c.y;
    const mx = (x1 + x2) / 2;
    edges.push({ from: p.id, to: c.id, color, depth: c.depth, d: `M${r(x1)},${r(y1)} C${r(mx)},${r(y1)} ${r(mx)},${r(y2)} ${r(x2)},${r(y2)}` });
  };
  const edgeV = (p: MindmapBox, c: MindmapBox, color: string) => {
    const x1 = p.x;
    const y1 = p.y + p.h / 2;
    const x2 = c.x;
    const y2 = c.y - c.h / 2;
    const my = (y1 + y2) / 2;
    edges.push({ from: p.id, to: c.id, color, depth: c.depth, d: `M${r(x1)},${r(y1)} C${r(x1)},${r(my)} ${r(x2)},${r(my)} ${r(x2)},${r(y2)}` });
  };

  // Horizontal: Kinder rechts (dir 1) oder links (dir -1) vom Elternpunkt
  const placeH = (n: MindmapTreeNode, edgeX: number, cy: number, dir: 1 | -1, parent: MindmapBox) => {
    const s = sizeOf(n);
    const box = addBox(n, edgeX + (dir * s.w) / 2, cy, dir);
    edgeH(parent, box, dir, n.color);
    placeKidsH(n, box, dir);
  };
  const placeKidsH = (n: MindmapTreeNode, box: MindmapBox, dir: 1 | -1, kidsOverride?: MindmapTreeNode[]) => {
    const kids = kidsOverride ?? visibleKids(n);
    if (!kids.length) return;
    let total = 0;
    kids.forEach((k, i) => (total += (extent.get(k.topic.id) ?? 0) + (i ? gapAt(k.depth) : 0)));
    let y = box.y - total / 2;
    kids.forEach((k, i) => {
      if (i) y += gapAt(k.depth);
      const e = extent.get(k.topic.id) ?? 0;
      placeH(k, box.x + (dir * box.w) / 2 + dir * H_GAP, y + e / 2, dir, box);
      y += e;
    });
  };

  const placeV = (n: MindmapTreeNode, cx: number, topY: number, parent: MindmapBox) => {
    const s = sizeOf(n);
    const box = addBox(n, cx, topY + s.h / 2, 1);
    edgeV(parent, box, n.color);
    placeKidsV(n, box);
  };
  const placeKidsV = (n: MindmapTreeNode, box: MindmapBox) => {
    const kids = visibleKids(n);
    if (!kids.length) return;
    let total = 0;
    kids.forEach((k, i) => (total += (extent.get(k.topic.id) ?? 0) + (i ? gapAt(k.depth) : 0)));
    let x = box.x - total / 2;
    // Zeilenhöhe der nächsten Ebene: größte Höhe der Geschwister, damit sie auf einer Linie stehen
    const top = box.y + box.h / 2 + DOWN_LEVEL_GAP;
    kids.forEach((k, i) => {
      if (i) x += gapAt(k.depth);
      const e = extent.get(k.topic.id) ?? 0;
      placeV(k, x + e / 2, top, box);
      x += e;
    });
  };

  const root = tree.root;
  if (vertical) {
    calc(root);
    const rootBox = addBox(root, 0, 0, 1);
    placeKidsV(root, rootBox);
  } else {
    for (const k of root.children) calc(k);
    const rootBox = addBox(root, 0, 0, 1);
    const kids = root.children;
    if (layout === 'right') {
      placeKidsH(root, rootBox, 1, kids);
    } else {
      // Im Uhrzeigersinn: erste Hälfte rechts (oben nach unten), Rest links (unten nach oben),
      // Aufteilung nach Höhe, damit beide Seiten ähnlich groß sind.
      const heights = kids.map((k) => extent.get(k.topic.id) ?? 0);
      const all = heights.reduce((a, b) => a + b, 0);
      let acc = 0;
      let split = kids.length;
      for (let i = 0; i < kids.length; i++) {
        if (i > 0 && acc + heights[i] / 2 > all / 2) {
          split = i;
          break;
        }
        acc += heights[i];
      }
      if (kids.length > 1 && split >= kids.length) split = kids.length - 1;
      placeKidsH(root, rootBox, 1, kids.slice(0, split));
      placeKidsH(root, rootBox, -1, kids.slice(split).reverse());
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x - b.w / 2);
    maxX = Math.max(maxX, b.x + b.w / 2);
    minY = Math.min(minY, b.y - b.h / 2);
    maxY = Math.max(maxY, b.y + b.h / 2);
  }
  return { boxes, byId, edges, bounds: { minX, minY, maxX, maxY } };
}

function r(n: number) {
  return Math.round(n * 10) / 10;
}

// ---------- Text ----------

/** Gliederung als eingerückte Zeilen (für Text, Word, Markdown) */
export function mindmapToLines(rawTopics: MindmapTopic[], rootFallback = 'Mindmap'): string[] {
  const tree = buildMindmapTree(rawTopics);
  const lines: string[] = [];
  const walk = (n: MindmapTreeNode) => {
    const text = (n.topic.text || '').replace(/\s+/g, ' ').trim() || '…';
    lines.push(n.depth === 0 ? text : `${'  '.repeat(n.depth - 1)}- ${text}`);
    n.children.forEach(walk);
  };
  if (!tree.root.topic.text.trim()) tree.root.topic = { ...tree.root.topic, text: rootFallback };
  walk(tree.root);
  return lines;
}

export function mindmapToPlainText(attrs: { title?: string; topics?: MindmapTopic[] }): string {
  const lines = mindmapToLines(attrs.topics ?? [], attrs.title || 'Mindmap');
  return lines.join('\n');
}

/**
 * Gliederung (eingerückte Zeilen, Spiegelstriche, Nummern) in Punkte
 * umwandeln. Die oberste Ebene hängt unter parentId.
 */
export function parseOutline(text: string, parentId: string = MINDMAP_ROOT_ID, startOrder = 0): MindmapTopic[] {
  const out: MindmapTopic[] = [];
  const stack: { indent: number; id: string; count: number }[] = [];
  let topCount = startOrder;
  const counts = new Map<string, number>();
  for (const rawLine of text.replace(/\r/g, '').split('\n')) {
    if (!rawLine.trim()) continue;
    const expanded = rawLine.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    const content = expanded
      .trim()
      .replace(/^([-*+•–]|\d+[.)]|[a-z][.)])\s+/i, '')
      .trim();
    if (!content) continue;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].id : parentId;
    let order: number;
    if (parent === parentId) {
      order = topCount++;
    } else {
      order = counts.get(parent) ?? 0;
      counts.set(parent, order + 1);
    }
    const id = createTopicId();
    out.push({ id, parentId: parent, text: content.slice(0, 2000), order });
    stack.push({ indent, id, count: 0 });
  }
  return out;
}
