// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zuordnungs- und Reihenfolge-Block ("matching"): Karten per Drag & Drop (oder
 * Antippen) Begriffen bzw. Gruppen zuordnen oder in die richtige Reihenfolge
 * bringen. Wie beim Lückentext liegen die Antworten der Lesenden NICHT im
 * Dokument, sondern auf dem Server (bzw. lokal ohne Anmeldung).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import type { ClozeSaveMode } from '../cloze/cloze';
import { CLOZE_SAVE_MODES } from '../cloze/cloze';
import {
  createMatchingId,
  createMatchingShortId,
  matchingKindLabel,
  matchingStartOrder,
  matchingTask,
  matchingToPlainText,
  normalizeMatchingItems,
  normalizeMatchingKind,
  normalizeMatchingTargets,
  type MatchingItem,
  type MatchingKind,
  type MatchingTarget,
} from './matching-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export type MatchingSaveMode = ClozeSaveMode;

export interface MatchingAttributes {
  matchingId: string | null;
  kind: MatchingKind;
  title: string;
  instruction: string;
  targets: MatchingTarget[];
  items: MatchingItem[];
  allowCheck: boolean;
  allowSolution: boolean;
  saveMode: MatchingSaveMode;
  groupIds: string[];
}

export interface MatchingOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type MatchingStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    matching: {
      insertMatching: (opts?: { kind?: MatchingKind } & Partial<MatchingAttributes>) => ReturnType;
    };
  }
  interface Storage {
    matching: MatchingStorage;
  }
}

const bool = (attr: string, key: string, def: boolean) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attr);
    return v === null ? def : v === 'true';
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(!!attrs[key]) }),
});

const str = (attr: string, key: string) => ({
  default: '',
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? '',
  renderHTML: (attrs: Record<string, any>) => (attrs[key] ? { [attr]: String(attrs[key]) } : {}),
});

export const MATCHING_DEFAULT_INSTRUCTION: Record<MatchingKind, string> = {
  pairs: 'Ordne jedem Begriff die passende Karte zu.',
  categories: 'Ziehe jede Karte in die passende Gruppe.',
  order: 'Bringe die Karten in die richtige Reihenfolge.',
};

/** Startinhalt für einen neuen Block. */
export function newMatchingContent(kind: MatchingKind): Pick<MatchingAttributes, 'targets' | 'items'> {
  const id = createMatchingShortId;
  if (kind === 'order') {
    return {
      targets: [],
      items: [1, 2, 3].map(() => ({ id: id(), text: '', targetId: null })),
    };
  }
  const targets = (kind === 'pairs' ? [1, 2, 3] : [1, 2]).map(() => ({ id: id(), text: '' }));
  const items =
    kind === 'pairs'
      ? targets.map((t) => ({ id: id(), text: '', targetId: t.id }))
      : targets.flatMap((t) => [1, 2].map(() => ({ id: id(), text: '', targetId: t.id })));
  return { targets, items };
}

export const Matching = Node.create<MatchingOptions, MatchingStorage>({
  name: 'matching',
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
      matchingId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-matching-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.matchingId ? { 'data-matching-id': attrs.matchingId } : {},
      },
      kind: {
        default: 'pairs',
        parseHTML: (el: HTMLElement) => normalizeMatchingKind(el.getAttribute('data-kind')),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-kind': normalizeMatchingKind(attrs.kind),
        }),
      },
      title: str('data-title', 'title'),
      instruction: str('data-instruction', 'instruction'),
      targets: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizeMatchingTargets(el.getAttribute('data-targets') || '[]'),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-targets': JSON.stringify(normalizeMatchingTargets(attrs.targets)),
        }),
      },
      items: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizeMatchingItems(el.getAttribute('data-items') || '[]'),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-items': JSON.stringify(normalizeMatchingItems(attrs.items)),
        }),
      },
      allowCheck: bool('data-allow-check', 'allowCheck', true),
      allowSolution: bool('data-allow-solution', 'allowSolution', false),
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as MatchingSaveMode;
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
    return [{ tag: 'div[data-type="matching"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Lösungen) für HTML-/Markdown-Export und Druck.
    const a = node.attrs as MatchingAttributes;
    const task = matchingTask(a);
    const cards = matchingStartOrder(task, 'export');
    const children: any[] = [
      ['p', { class: 'matching-title' }, ['strong', {}, a.title || matchingKindLabel(task.kind)]],
    ];
    if (a.instruction) children.push(['p', { class: 'matching-instruction' }, a.instruction]);
    if (task.kind === 'order') {
      children.push([
        'ul',
        { class: 'matching-cards' },
        ...cards.map((c) => ['li', {}, `☐ ___  ${c.text}`]),
      ]);
    } else {
      if (task.kind === 'pairs') {
        children.push([
          'ol',
          { class: 'matching-targets' },
          ...task.targets.map((t) => ['li', {}, `${t.text}  →  ________`]),
        ]);
      } else {
        children.push([
          'p',
          { class: 'matching-targets' },
          ['strong', {}, 'Gruppen: '],
          task.targets.map((t) => t.text).join(' · '),
        ]);
      }
      children.push([
        'p',
        { class: 'matching-cards' },
        ['strong', {}, 'Karten: '],
        cards.map((c) => c.text).join(' · '),
      ]);
    }
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'matching', class: 'lt4-matching' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    const a = node.attrs as MatchingAttributes;
    return matchingToPlainText(a.title, a.instruction, matchingTask(a));
  },

  addNodeView() {
    const view = this.options.view;
    return ReactNodeViewRenderer(view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        // Eigenes Ziehen der Karten nicht an ProseMirror weitergeben
        if (target.closest?.('[data-matching-card], [data-matching-drop]')) return true;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.(
          'input, textarea, select, button, label, [data-matching-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertMatching:
        (opts = {}) =>
        ({ commands }) => {
          const { kind: rawKind, ...attrs } = opts;
          const kind = normalizeMatchingKind(rawKind);
          const matchingId = createMatchingId();
          this.storage.autoOpenId = matchingId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              kind,
              instruction: MATCHING_DEFAULT_INSTRUCTION[kind],
              ...newMatchingContent(kind),
              ...attrs,
              matchingId,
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
        key: new PluginKey('lt4MatchingIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.matchingId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, matchingId: createMatchingId() } });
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
