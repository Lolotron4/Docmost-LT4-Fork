// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lernkarten-Block ("flashcards"): Karteikarten mit Vorder- und Rückseite,
 * die man nach dem Karteikasten-Prinzip wiederholt. Der Lernstand liegt NICHT
 * im Dokument, sondern pro Person auf dem Server (bzw. lokal ohne Anmeldung
 * und in der Client-App).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createFlashcardDeckId,
  FLASHCARD_DIRECTIONS,
  FLASHCARD_SAVE_MODES,
  flashcardsToPlainText,
  flashcardUsableCards,
  newFlashcard,
  normalizeFlashcards,
  type Flashcard,
  type FlashcardDirection,
  type FlashcardSaveMode,
} from './flashcards-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface FlashcardsAttributes {
  deckId: string | null;
  title: string;
  instruction: string;
  cards: Flashcard[];
  direction: FlashcardDirection;
  /** neue Karten in zufälliger Reihenfolge abfragen */
  shuffle: boolean;
  saveMode: FlashcardSaveMode;
  /** höchstens so viele neue Karten pro Lernrunde (0 = alle) */
  newPerSession: number;
}

export interface FlashcardsOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type FlashcardsStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    flashcards: {
      insertFlashcards: (attrs?: Partial<FlashcardsAttributes>) => ReturnType;
    };
  }
  interface Storage {
    flashcards: FlashcardsStorage;
  }
}

const str = (attr: string, key: string) => ({
  default: '',
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? '',
  renderHTML: (attrs: Record<string, any>) => (attrs[key] ? { [attr]: String(attrs[key]) } : {}),
});

export const Flashcards = Node.create<FlashcardsOptions, FlashcardsStorage>({
  name: 'flashcards',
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
      deckId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-deck-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.deckId ? { 'data-deck-id': attrs.deckId } : {},
      },
      title: str('data-title', 'title'),
      instruction: str('data-instruction', 'instruction'),
      cards: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizeFlashcards(el.getAttribute('data-cards') || '[]'),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-cards': JSON.stringify(normalizeFlashcards(attrs.cards)),
        }),
      },
      direction: {
        default: 'front',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-direction') as FlashcardDirection;
          return FLASHCARD_DIRECTIONS.includes(v) ? v : 'front';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-direction': attrs.direction || 'front',
        }),
      },
      shuffle: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-shuffle') !== 'false',
        renderHTML: (attrs: Record<string, any>) => ({ 'data-shuffle': String(!!attrs.shuffle) }),
      },
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as FlashcardSaveMode;
          return FLASHCARD_SAVE_MODES.includes(v) ? v : 'person';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-save-mode': attrs.saveMode || 'person',
        }),
      },
      newPerSession: {
        default: 0,
        parseHTML: (el: HTMLElement) => {
          const n = Number(el.getAttribute('data-new-per-session'));
          return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
        },
        renderHTML: (attrs: Record<string, any>) =>
          attrs.newPerSession > 0 ? { 'data-new-per-session': String(attrs.newPerSession) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="flashcards"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung für HTML-/Markdown-Export und Druck: Tabelle Vorder-/Rückseite.
    const a = node.attrs as FlashcardsAttributes;
    const cards = flashcardUsableCards(normalizeFlashcards(a.cards));
    const children: any[] = [
      ['p', { class: 'flashcards-title' }, ['strong', {}, a.title || 'Lernkarten']],
    ];
    if (a.instruction) children.push(['p', { class: 'flashcards-instruction' }, a.instruction]);
    if (cards.length) {
      children.push([
        'table',
        { class: 'flashcards-table' },
        [
          'tbody',
          {},
          ['tr', {}, ['th', {}, 'Vorderseite'], ['th', {}, 'Rückseite']],
          ...cards.map((c) => ['tr', {}, ['td', {}, c.front], ['td', {}, c.back]]),
        ],
      ]);
    }
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'flashcards', class: 'lt4-flashcards' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    const a = node.attrs as FlashcardsAttributes;
    return flashcardsToPlainText(a.title, a.instruction, normalizeFlashcards(a.cards));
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
          'input, textarea, select, button, label, [data-flashcards-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertFlashcards:
        (attrs = {}) =>
        ({ commands }) => {
          const deckId = createFlashcardDeckId();
          this.storage.autoOpenId = deckId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              instruction: 'Lerne die Karten. Fällige Karten kommen automatisch wieder.',
              cards: [newFlashcard(), newFlashcard()],
              ...attrs,
              deckId,
            },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jeder Block braucht eine eigene ID (der Lernstand hängt daran). Beim
      // Kopieren/Einfügen entstehen Doppelte; die bekommen eine neue ID.
      new Plugin({
        key: new PluginKey('lt4FlashcardIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.deckId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, deckId: createFlashcardDeckId() } });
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
