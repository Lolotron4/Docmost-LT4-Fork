// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Freitext-Block ("freetext"): eine offene Frage, auf die Lernende eine
 * eigene Antwort schreiben und abgeben. Wer die Seite bearbeiten darf, gibt
 * Feedback und vergibt Punkte. Antworten, Feedback und Punkte liegen NICHT
 * im Dokument, sondern in lt4_freetext_answers (bzw. lokal ohne Anmeldung).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createFreetextId,
  formatFreetextPoints,
  FREETEXT_SAVE_MODES,
  FREETEXT_SOLUTION_MODES,
  freetextMaxPoints,
  freetextToPlainText,
  type FreetextSaveMode,
  type FreetextSolutionMode,
} from './freetext-utils';
import {
  normalizePeerCount,
  normalizePeerCriteria,
  normalizePeerVisibility,
  type PeerCriterion,
  type PeerVisibility,
} from './peer-review-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface FreetextAttributes {
  freetextId: string | null;
  title: string;
  /** Aufgabenstellung */
  question: string;
  /** 0 = ohne Punkte (nur Feedback) */
  maxPoints: number;
  /** Optionale Wortgrenzen (0 = keine) */
  minWords: number;
  maxWords: number;
  /** Musterlösung bzw. Erwartungshorizont für die Lehrkraft */
  sampleSolution: string;
  solutionMode: FreetextSolutionMode;
  saveMode: FreetextSaveMode;
  groupIds: string[];
  /** Peer-Feedback: Lernende bewerten Antworten anderer (siehe peer-review-utils) */
  peerEnabled: boolean;
  /** Wie viele Antworten jede Person bzw. Gruppe bewertet */
  peerCount: number;
  peerCriteria: PeerCriterion[];
  /** Namen gegenseitig verbergen (die Lehrkraft sieht immer alles) */
  peerAnonymous: boolean;
  peerVisibility: PeerVisibility;
}

export interface FreetextOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type FreetextStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    freetext: {
      insertFreetext: (attrs?: Partial<FreetextAttributes>) => ReturnType;
    };
  }
  interface Storage {
    freetext: FreetextStorage;
  }
}

const str = (attr: string, key: string) => ({
  default: '',
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? '',
  renderHTML: (attrs: Record<string, any>) => (attrs[key] ? { [attr]: String(attrs[key]) } : {}),
});

const num = (attr: string, key: string, def: number) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = Number(el.getAttribute(attr));
    return Number.isFinite(v) && v >= 0 ? v : def;
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(Number(attrs[key]) || 0) }),
});

export const Freetext = Node.create<FreetextOptions, FreetextStorage>({
  name: 'freetext',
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
      freetextId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-freetext-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.freetextId ? { 'data-freetext-id': attrs.freetextId } : {},
      },
      title: str('data-title', 'title'),
      question: str('data-question', 'question'),
      maxPoints: num('data-max-points', 'maxPoints', 0),
      minWords: num('data-min-words', 'minWords', 0),
      maxWords: num('data-max-words', 'maxWords', 0),
      sampleSolution: str('data-sample-solution', 'sampleSolution'),
      solutionMode: {
        default: 'afterGrading',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-solution-mode') as FreetextSolutionMode;
          return FREETEXT_SOLUTION_MODES.includes(v) ? v : 'afterGrading';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-solution-mode': attrs.solutionMode || 'afterGrading',
        }),
      },
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as FreetextSaveMode;
          return FREETEXT_SAVE_MODES.includes(v) ? v : 'person';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-save-mode': attrs.saveMode || 'person',
        }),
      },
      peerEnabled: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-peer') === 'true',
        renderHTML: (attrs: Record<string, any>) => (attrs.peerEnabled ? { 'data-peer': 'true' } : {}),
      },
      peerCount: {
        default: 2,
        parseHTML: (el: HTMLElement) => normalizePeerCount(el.getAttribute('data-peer-count')),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.peerEnabled ? { 'data-peer-count': String(normalizePeerCount(attrs.peerCount)) } : {},
      },
      peerCriteria: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizePeerCriteria(el.getAttribute('data-peer-criteria')),
        renderHTML: (attrs: Record<string, any>) => {
          const list = normalizePeerCriteria(attrs.peerCriteria);
          return list.length ? { 'data-peer-criteria': JSON.stringify(list) } : {};
        },
      },
      peerAnonymous: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-peer-anonymous') !== 'false',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.peerAnonymous === false ? { 'data-peer-anonymous': 'false' } : {},
      },
      peerVisibility: {
        default: 'afterOwn',
        parseHTML: (el: HTMLElement) => normalizePeerVisibility(el.getAttribute('data-peer-visibility')),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.peerEnabled ? { 'data-peer-visibility': normalizePeerVisibility(attrs.peerVisibility) } : {},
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
    return [{ tag: 'div[data-type="freetext"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Musterlösung) für HTML-/Markdown-Export und Druck.
    const a = node.attrs as FreetextAttributes;
    const max = freetextMaxPoints(a);
    const children: any[] = [
      [
        'p',
        { class: 'freetext-title' },
        ['strong', {}, a.title || 'Freitext-Antwort'],
        max > 0 ? ` (${formatFreetextPoints(max)} Punkte)` : '',
      ],
    ];
    if (a.question) children.push(['p', { class: 'freetext-question' }, a.question]);
    children.push(['p', { class: 'freetext-answer' }, 'Antwort: ______________________________']);
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'freetext', class: 'lt4-freetext' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    const a = node.attrs as FreetextAttributes;
    return freetextToPlainText(a.title, a.question, freetextMaxPoints(a));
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
          'input, textarea, select, button, label, [data-freetext-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertFreetext:
        (attrs = {}) =>
        ({ commands }) => {
          const freetextId = createFreetextId();
          this.storage.autoOpenId = freetextId;
          return commands.insertContent({
            type: this.name,
            attrs: { ...attrs, freetextId },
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
        key: new PluginKey('lt4FreetextIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.freetextId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, freetextId: createFreetextId() } });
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
