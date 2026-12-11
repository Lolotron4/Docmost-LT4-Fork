// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Whiteboard-Block ("whiteboard"): gemeinsame Zeichenfläche auf Basis von
 * Excalidraw. In der Web-App liegen die Elemente live im Yjs-Dokument der
 * Seite (eigene Y.Map je boardId), sodass mehrere Personen gleichzeitig
 * zeichnen. Zusätzlich speichert der Block regelmäßig ein SVG mit
 * eingebetteter Szene als Anhang (attachmentId/src): Vorschau für Export,
 * Freigaben, Verlauf und die Client-App, und Quelle für Kopien.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface WhiteboardAttributes {
  boardId: string | null;
  title: string;
  attachmentId: string | null;
  src: string;
  /** Höhe der Vorschau im Dokument in Pixeln */
  height: number;
}

export interface WhiteboardOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type WhiteboardStorage = {
  /** Nach dem Einfügen gleich die große Zeichenfläche öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    whiteboard: {
      insertWhiteboard: (attrs?: Partial<WhiteboardAttributes>) => ReturnType;
    };
  }
  interface Storage {
    whiteboard: WhiteboardStorage;
  }
}

export const WHITEBOARD_DEFAULT_HEIGHT = 420;

export function createWhiteboardId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Name der Y.Map mit den Elementen eines Boards im Seiten-Dokument. */
export const whiteboardElementsKey = (boardId: string) => `lt4-whiteboard:${boardId}`;
/** Name der Y.Map mit den Bildern (Dateiverweisen) eines Boards. */
export const whiteboardFilesKey = (boardId: string) => `lt4-whiteboard-files:${boardId}`;

const str = (name: string, attr: string, def: any = '') => ({
  default: def,
  parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? def,
  renderHTML: (attrs: Record<string, any>) =>
    attrs[attr] ? { [`data-${name}`]: String(attrs[attr]) } : {},
});

export const Whiteboard = Node.create<WhiteboardOptions, WhiteboardStorage>({
  name: 'whiteboard',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },

  addStorage() {
    return { autoOpenId: null };
  },

  addAttributes() {
    return {
      boardId: str('board-id', 'boardId', null),
      title: str('title', 'title'),
      attachmentId: str('attachment-id', 'attachmentId', null),
      src: str('src', 'src'),
      height: {
        default: WHITEBOARD_DEFAULT_HEIGHT,
        parseHTML: (el: HTMLElement) => {
          const n = parseInt(el.getAttribute('data-height') || '', 10);
          return Number.isFinite(n) && n > 0 ? n : WHITEBOARD_DEFAULT_HEIGHT;
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-height': String(attrs.height || WHITEBOARD_DEFAULT_HEIGHT),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="whiteboard"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung für HTML-/Markdown-Export und Druck: das letzte Bild.
    const a = node.attrs as WhiteboardAttributes;
    const children: any[] = [];
    if (a.title) children.push(['p', { class: 'whiteboard-title' }, ['strong', {}, a.title]]);
    if (a.src) children.push(['img', { src: a.src, alt: a.title || 'Whiteboard' }]);
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'whiteboard', class: 'lt4-whiteboard' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    return (node.attrs as WhiteboardAttributes).title || 'Whiteboard';
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, [data-whiteboard-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertWhiteboard:
        (attrs) =>
        ({ commands }) => {
          const boardId = createWhiteboardId();
          this.storage.autoOpenId = boardId;
          return commands.insertContent({
            type: this.name,
            attrs: { ...attrs, boardId },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jedes Board braucht eine eigene ID. Beim Kopieren/Einfügen entstehen
      // Doppelte; die bekommen eine neue ID (und starten mit dem gespeicherten
      // Bild als Kopie).
      new Plugin({
        key: new PluginKey('lt4WhiteboardIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.boardId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, boardId: createWhiteboardId() } });
            } else {
              seen.add(id);
            }
          });
          if (!fixes.length) return null;
          const tr = state.tr;
          for (const f of fixes) tr.setNodeMarkup(f.pos, undefined, f.attrs);
          return tr;
        },
      }),
    ];
  },
});
