// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lückentext-Block ("cloze"): Anweisung, optionale Wortliste und ein Text, in
 * dem Lücken in eckigen Klammern stehen. Lesende füllen die Lücken aus; die
 * Antworten liegen NICHT im Dokument, sondern pro Person auf dem Server (bzw.
 * lokal, wenn niemand angemeldet ist). Das Dokument enthält nur die Aufgabe.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { clozeToBlankText, clozeWordBank, createClozeId } from './cloze-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface ClozeAttributes {
  clozeId: string | null;
  title: string;
  instruction: string;
  text: string;
  extraWords: string;
  showWordBank: boolean;
  inputMode: 'text' | 'select';
  caseSensitive: boolean;
  allowCheck: boolean;
  allowSolution: boolean;
  /** Wo Antworten landen: pro Person, für alle gemeinsam, pro Gruppe, gar nicht. */
  saveMode: ClozeSaveMode;
  /** Nur bei saveMode "group": erlaubte Gruppen (leer = alle Gruppen der Person). */
  groupIds: string[];
}

/** all = Für alle: Lösungen (nur mit Schreibrecht), allEdit = Für alle: gemeinsam bearbeiten */
export type ClozeSaveMode = 'person' | 'all' | 'allEdit' | 'group' | 'none';
export const CLOZE_SAVE_MODES: ClozeSaveMode[] = ['person', 'all', 'allEdit', 'group', 'none'];

export interface ClozeOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type ClozeStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    cloze: {
      insertCloze: (attrs?: Partial<ClozeAttributes>) => ReturnType;
    };
  }
  interface Storage {
    cloze: ClozeStorage;
  }
}

const bool = (name: string, def: boolean) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`);
    return v === null ? def : v === 'true';
  },
  renderHTML: (attrs: Record<string, any>) => ({
    [`data-${name}`]: String(!!attrs[camel(name)]),
  }),
});

const str = (name: string, def = '') => ({
  default: def,
  parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? def,
  renderHTML: (attrs: Record<string, any>) => {
    const v = attrs[camel(name)];
    return v ? { [`data-${name}`]: String(v) } : {};
  },
});

function camel(name: string) {
  return name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export const Cloze = Node.create<ClozeOptions, ClozeStorage>({
  name: 'cloze',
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
      clozeId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-cloze-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.clozeId ? { 'data-cloze-id': attrs.clozeId } : {},
      },
      title: str('title'),
      instruction: str('instruction'),
      text: str('text'),
      extraWords: str('extra-words'),
      showWordBank: bool('show-word-bank', true),
      inputMode: {
        default: 'text',
        parseHTML: (el: HTMLElement) =>
          el.getAttribute('data-input-mode') === 'select' ? 'select' : 'text',
        renderHTML: (attrs: Record<string, any>) => ({
          'data-input-mode': attrs.inputMode === 'select' ? 'select' : 'text',
        }),
      },
      caseSensitive: bool('case-sensitive', false),
      allowCheck: bool('allow-check', true),
      allowSolution: bool('allow-solution', false),
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as ClozeSaveMode;
          return CLOZE_SAVE_MODES.includes(v) ? v : 'person';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-save-mode': attrs.saveMode || 'person',
        }),
      },
      groupIds: {
        default: [],
        parseHTML: (el: HTMLElement) =>
          (el.getAttribute('data-group-ids') || '').split(',').filter(Boolean),
        renderHTML: (attrs: Record<string, any>) =>
          Array.isArray(attrs.groupIds) && attrs.groupIds.length
            ? { 'data-group-ids': attrs.groupIds.join(',') }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="cloze"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Lösungen) für HTML-/Markdown-Export und Druck.
    const a = node.attrs as ClozeAttributes;
    const children: any[] = [
      ['p', { class: 'cloze-title' }, ['strong', {}, a.title || 'Lückentext']],
    ];
    if (a.instruction) children.push(['p', { class: 'cloze-instruction' }, a.instruction]);
    if (a.showWordBank) {
      const words = clozeWordBank(a.text, a.extraWords, a.clozeId || '');
      if (words.length) {
        children.push(['p', { class: 'cloze-words' }, `Wörter: ${words.join(', ')}`]);
      }
    }
    for (const line of clozeToBlankText(a.text).split('\n')) {
      children.push(['p', { class: 'cloze-line' }, line]);
    }
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'cloze', class: 'lt4-cloze' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    const a = node.attrs as ClozeAttributes;
    return [a.title, a.instruction, clozeToBlankText(a.text, '___')]
      .filter(Boolean)
      .join('\n');
  },

  addNodeView() {
    const view = this.options.view;
    return ReactNodeViewRenderer(view, {
      // Eingaben, Klicks und Tasten im Block gehören dem Block, nicht dem Editor
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, [data-cloze-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertCloze:
        (attrs) =>
        ({ commands }) => {
          const clozeId = createClozeId();
          this.storage.autoOpenId = clozeId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              instruction: 'Fülle die Lücken.',
              ...attrs,
              clozeId,
            },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jeder Block braucht eine eigene ID (Antworten hängen daran). Beim
      // Kopieren/Einfügen entstehen Doppelte; die bekommen eine neue ID.
      new Plugin({
        key: new PluginKey('lt4ClozeIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.clozeId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, clozeId: createClozeId() } });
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
