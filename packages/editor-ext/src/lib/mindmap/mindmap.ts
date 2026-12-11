// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Mindmap-Block ("mindmap") zum gemeinsamen Ideensammeln.
 *
 * In der Web-App liegen die Punkte live im Yjs-Dokument der Seite (eigene
 * Y.Map je mapId, ein Eintrag pro Punkt), damit mehrere Personen
 * gleichzeitig Punkte anlegen, umbenennen und verschieben können, ohne sich
 * gegenseitig zu überschreiben. Zusätzlich steht ein Abbild aller Punkte im
 * Attribut "topics": für Export, Freigaben, Verlauf, Kopien und die
 * Client-App (die ohne Yjs direkt mit dem Attribut arbeitet).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  buildMindmapTree,
  createMindmapId,
  defaultMindmapTopics,
  MINDMAP_DEFAULT_HEIGHT,
  mindmapToPlainText,
  normalizeLayout,
  type MindmapLayout,
  type MindmapTopic,
  type MindmapTreeNode,
} from './mindmap-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface MindmapAttributes {
  mapId: string | null;
  title: string;
  topics: MindmapTopic[];
  layout: MindmapLayout;
  /** Höhe der Fläche im Dokument in Pixeln */
  height: number;
}

export interface MindmapOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type MindmapStorage = {
  /** Nach dem Einfügen gleich das zentrale Thema bearbeiten */
  autoEditId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mindmap: {
      insertMindmap: (attrs?: Partial<MindmapAttributes>) => ReturnType;
    };
  }
  interface Storage {
    mindmap: MindmapStorage;
  }
}

/** Name der Y.Map mit den Punkten einer Mindmap im Seiten-Dokument */
export const mindmapTopicsKey = (mapId: string) => `lt4-mindmap:${mapId}`;

const json = <T,>(attr: string, key: string, def: () => T) => ({
  default: def(),
  parseHTML: (el: HTMLElement) => {
    const raw = el.getAttribute(attr);
    if (!raw) return def();
    try {
      return JSON.parse(raw);
    } catch {
      return def();
    }
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: JSON.stringify(attrs[key] ?? def()) }),
});

/** Gliederung als verschachtelte Liste (lesbar in HTML-/Markdown-Export) */
function outlineDom(n: MindmapTreeNode): any[] {
  const text = n.topic.text.trim() || '…';
  if (!n.children.length) return ['li', {}, text];
  return ['li', {}, text, ['ul', {}, ...n.children.map(outlineDom)]];
}

export const Mindmap = Node.create<MindmapOptions, MindmapStorage>({
  name: 'mindmap',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },

  addStorage() {
    return { autoEditId: null };
  },

  addAttributes() {
    return {
      mapId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-map-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.mapId ? { 'data-map-id': attrs.mapId } : {}),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) => (attrs.title ? { 'data-title': String(attrs.title) } : {}),
      },
      topics: json<MindmapTopic[]>('data-topics', 'topics', () => defaultMindmapTopics()),
      layout: {
        default: 'map',
        parseHTML: (el: HTMLElement) => normalizeLayout(el.getAttribute('data-layout')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-layout': normalizeLayout(attrs.layout) }),
      },
      height: {
        default: MINDMAP_DEFAULT_HEIGHT,
        parseHTML: (el: HTMLElement) => {
          const n = parseInt(el.getAttribute('data-height') || '', 10);
          return Number.isFinite(n) && n > 0 ? n : MINDMAP_DEFAULT_HEIGHT;
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-height': String(attrs.height || MINDMAP_DEFAULT_HEIGHT),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mindmap"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as MindmapAttributes;
    const tree = buildMindmapTree(a.topics ?? []);
    const children: any[] = [];
    if (a.title) children.push(['p', { class: 'mindmap-title' }, ['strong', {}, a.title]]);
    children.push(['ul', {}, outlineDom(tree.root)]);
    return [
      'div',
      mergeAttributes({ 'data-type': 'mindmap', class: 'lt4-mindmap' }, this.options.HTMLAttributes, HTMLAttributes),
      ...children,
    ];
  },

  renderText({ node }) {
    return mindmapToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, label, [data-mindmap-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertMindmap:
        (attrs = {}) =>
        ({ commands }) => {
          const mapId = createMindmapId();
          this.storage.autoEditId = mapId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              topics: defaultMindmapTopics(),
              layout: 'map',
              height: MINDMAP_DEFAULT_HEIGHT,
              ...attrs,
              mapId,
            },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jede Mindmap braucht eine eigene ID. Kopien bekommen eine neue und
      // starten mit dem gespeicherten Abbild der Punkte.
      new Plugin({
        key: new PluginKey('lt4MindmapIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.mapId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, mapId: createMindmapId() } });
            } else {
              seen.add(id);
            }
          });
          if (!fixes.length) return null;
          const tr = state.tr;
          for (const f of fixes) tr.setNodeMarkup(f.pos, undefined, f.attrs);
          tr.setMeta('addToHistory', false);
          return tr;
        },
      }),
    ];
  },
});
