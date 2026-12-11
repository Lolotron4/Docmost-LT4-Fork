// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Umfrage-Block ("poll"): Frage mit Optionen zum Abstimmen (eine Option,
 * mehrere Optionen oder Terminumfrage mit Ja/Vielleicht/Nein). Die Stimmen
 * liegen NICHT im Dokument, sondern auf dem Server (Tabelle lt4_poll_votes),
 * damit niemand fremde Stimmen im Seiteninhalt sieht – auch nicht bei
 * anonymen Umfragen.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createPollId,
  newPollOption,
  normalizePollAttrs,
  normalizePollKind,
  normalizePollOptions,
  normalizePollVisibility,
  pollOptionLabel,
  pollToPlainText,
  pollVisibleOptions,
  type PollAttributes,
  type PollKind,
} from './poll-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface PollOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type PollStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    poll: {
      insertPoll: (opts?: Partial<PollAttributes>) => ReturnType;
    };
  }
  interface Storage {
    poll: PollStorage;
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

export const Poll = Node.create<PollOptions, PollStorage>({
  name: 'poll',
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
      pollId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-poll-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.pollId ? { 'data-poll-id': attrs.pollId } : {},
      },
      question: str('data-question', 'question'),
      description: str('data-description', 'description'),
      kind: {
        default: 'single',
        parseHTML: (el: HTMLElement) => normalizePollKind(el.getAttribute('data-kind')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-kind': attrs.kind || 'single' }),
      },
      options: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizePollOptions(el.getAttribute('data-options') || '[]'),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-options': JSON.stringify(normalizePollOptions(attrs.options)),
        }),
      },
      maxChoices: {
        default: 0,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-max-choices')) || 0,
        renderHTML: (attrs: Record<string, any>) =>
          attrs.maxChoices ? { 'data-max-choices': String(attrs.maxChoices) } : {},
      },
      allowMaybe: bool('data-allow-maybe', 'allowMaybe', true),
      anonymous: bool('data-anonymous', 'anonymous', false),
      resultsVisibility: {
        default: 'always',
        parseHTML: (el: HTMLElement) => normalizePollVisibility(el.getAttribute('data-results')),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-results': attrs.resultsVisibility || 'always',
        }),
      },
      allowChange: bool('data-allow-change', 'allowChange', true),
      closesAt: str('data-closes-at', 'closesAt'),
      closed: bool('data-closed', 'closed', false),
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
    return [{ tag: 'div[data-type="poll"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Stimmen) für HTML-/Markdown-Export und Druck.
    const a = normalizePollAttrs(node.attrs);
    const box = a.kind === 'multiple' ? '☐' : '○';
    const children: any[] = [
      ['p', { class: 'poll-question' }, ['strong', {}, a.question || 'Umfrage']],
    ];
    if (a.description) children.push(['p', { class: 'poll-description' }, a.description]);
    children.push([
      'ul',
      { class: 'poll-options' },
      ...pollVisibleOptions(a.kind, a.options).map((o) => [
        'li',
        {},
        a.kind === 'schedule'
          ? `${pollOptionLabel(o)}: ☐ Ja ☐ Nein`
          : `${box} ${pollOptionLabel(o)}`,
      ]),
    ]);
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'poll', class: 'lt4-poll' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    return pollToPlainText(normalizePollAttrs(node.attrs));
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
          'input, textarea, select, button, label, [data-poll-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertPoll:
        (opts = {}) =>
        ({ commands }) => {
          const pollId = createPollId();
          this.storage.autoOpenId = pollId;
          const kind: PollKind = opts.kind ?? 'single';
          return commands.insertContent({
            type: this.name,
            attrs: {
              options:
                kind === 'schedule'
                  ? [newPollOption(), newPollOption()]
                  : [newPollOption(), newPollOption(), newPollOption()],
              ...opts,
              kind,
              pollId,
            },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jeder Block braucht eine eigene ID (Stimmen hängen daran). Beim
      // Kopieren/Einfügen entstehen Doppelte; die bekommen eine neue ID.
      new Plugin({
        key: new PluginKey('lt4PollIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.pollId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, pollId: createPollId() } });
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
