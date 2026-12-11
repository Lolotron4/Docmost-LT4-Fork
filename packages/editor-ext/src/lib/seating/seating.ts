// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sitzplan & Anwesenheit ("seating"): Sitzplan einer Klasse/Gruppe zum
 * Ziehen, Anwesenheitsliste pro Datum mit Auswertung und Zufallsgruppen.
 * Personen, Plätze und Gruppen stehen in den Attributen (gemeinsame
 * Bearbeitung über Yjs). Die Anwesenheit liegt NICHT im Dokument, sondern auf
 * dem Server (Tabelle lt4_attendance).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createSeatingId,
  defaultSeatingSeats,
  normalizeSeatingAttrs,
  seatingGrid,
  seatingPersonName,
  seatingToPlainText,
  type SeatingAttributes,
} from './seating-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface SeatingOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type SeatingStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich die Einstellungen öffnen. */
  autoOpenId: string | null;
  /** Reiter, mit dem ein neu eingefügter Block startet */
  autoTab: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    seating: {
      insertSeating: (opts?: Partial<SeatingAttributes> & { tab?: string }) => ReturnType;
    };
  }
  interface Storage {
    seating: SeatingStorage;
  }
}

const json = (attr: string, key: string) => ({
  default: [],
  parseHTML: (el: HTMLElement) => {
    try {
      return JSON.parse(el.getAttribute(attr) || '[]');
    } catch {
      return [];
    }
  },
  renderHTML: (attrs: Record<string, any>) =>
    Array.isArray(attrs[key]) && attrs[key].length ? { [attr]: JSON.stringify(attrs[key]) } : {},
});

const bool = (attr: string, key: string, def: boolean) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attr);
    return v === null ? def : v === 'true';
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(!!attrs[key]) }),
});

const num = (attr: string, key: string, def: number) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = Number(el.getAttribute(attr));
    return el.getAttribute(attr) !== null && Number.isFinite(v) ? v : def;
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(Number(attrs[key]) || def) }),
});

export const Seating = Node.create<SeatingOptions, SeatingStorage>({
  name: 'seating',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },

  addStorage() {
    return { autoOpenId: null, autoTab: null };
  },

  addAttributes() {
    return {
      seatingId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-seating-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.seatingId ? { 'data-seating-id': attrs.seatingId } : {},
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.title ? { 'data-title': String(attrs.title) } : {},
      },
      cols: num('data-cols', 'cols', 8),
      rows: num('data-rows', 'rows', 5),
      people: json('data-people', 'people'),
      seats: json('data-seats', 'seats'),
      groups: json('data-groups', 'groups'),
      showGroups: bool('data-show-groups', 'showGroups', false),
      attendance: bool('data-attendance', 'attendance', true),
      showOwn: bool('data-show-own', 'showOwn', false),
      lateCountsPresent: bool('data-late-present', 'lateCountsPresent', true),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="seating"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Anwesenheit) für HTML-/Markdown-Export und Druck.
    const a = normalizeSeatingAttrs(node.attrs);
    const grid = seatingGrid(a);
    const rows = grid.map((row) => [
      'tr',
      {},
      ...row.map((s) => [
        'td',
        { style: s ? 'border:1px solid #999;padding:4px 8px;min-width:70px' : 'padding:4px 8px' },
        s ? seatingPersonName(a, s.personId) || '–' : '',
      ]),
    ]);
    const children: any[] = [
      ['p', {}, ['strong', {}, a.title || 'Sitzplan']],
      ['p', { style: 'text-align:center' }, 'Tafel'],
      ['table', { class: 'lt4-seating-grid' }, ['tbody', {}, ...rows]],
    ];
    if (a.groups.length) {
      children.push([
        'ul',
        {},
        ...a.groups.map((g) => [
          'li',
          {},
          `${g.name}: ${g.personIds.map((id) => seatingPersonName(a, id)).filter(Boolean).join(', ')}`,
        ]),
      ]);
    }
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'seating', class: 'lt4-seating' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    return seatingToPlainText(normalizeSeatingAttrs(node.attrs));
  },

  addNodeView() {
    const view = this.options.view;
    return ReactNodeViewRenderer(view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.(
          'input, textarea, select, button, label, [data-seating-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertSeating:
        (opts = {}) =>
        ({ commands }) => {
          const seatingId = createSeatingId();
          const { tab, ...rest } = opts;
          this.storage.autoOpenId = seatingId;
          this.storage.autoTab = tab ?? null;
          const cols = rest.cols ?? 8;
          const rows = rest.rows ?? 5;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: 'Sitzplan',
              cols,
              rows,
              people: [],
              seats: defaultSeatingSeats(cols, rows),
              groups: [],
              ...rest,
              seatingId,
            },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jeder Block braucht eine eigene ID (Anwesenheit hängt daran). Beim
      // Kopieren/Einfügen entstehen Doppelte; die bekommen eine neue ID.
      new Plugin({
        key: new PluginKey('lt4SeatingIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.seatingId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, seatingId: createSeatingId() } });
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
