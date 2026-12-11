// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Auswahlfragen-Block ("quiz"): eine oder mehrere Fragen mit Antworten zum
 * Ankreuzen, je Frage Single Choice (genau eine) oder Multiple Choice
 * (mehrere). Wie beim Lückentext liegen die Antworten der Lesenden NICHT im
 * Dokument, sondern auf dem Server (bzw. lokal ohne Anmeldung).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import type { ClozeSaveMode } from '../cloze/cloze';
import { CLOZE_SAVE_MODES } from '../cloze/cloze';
import {
  createQuizId,
  newQuizQuestion,
  normalizeQuizQuestions,
  quizAnswerableQuestions,
  quizLetter,
  quizToPlainText,
  quizVisibleOptions,
  type QuizQuestion,
} from './quiz-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export type QuizSaveMode = ClozeSaveMode;

export interface QuizAttributes {
  quizId: string | null;
  title: string;
  instruction: string;
  questions: QuizQuestion[];
  /** Antworten in gemischter (aber pro Block fester) Reihenfolge zeigen */
  shuffle: boolean;
  allowCheck: boolean;
  allowSolution: boolean;
  saveMode: QuizSaveMode;
  groupIds: string[];
}

export interface QuizOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type QuizStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    quiz: {
      insertQuiz: (opts?: { multiple?: boolean } & Partial<QuizAttributes>) => ReturnType;
    };
  }
  interface Storage {
    quiz: QuizStorage;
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

export const Quiz = Node.create<QuizOptions, QuizStorage>({
  name: 'quiz',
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
      quizId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-quiz-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.quizId ? { 'data-quiz-id': attrs.quizId } : {},
      },
      title: str('data-title', 'title'),
      instruction: str('data-instruction', 'instruction'),
      questions: {
        default: [],
        parseHTML: (el: HTMLElement) => normalizeQuizQuestions(el.getAttribute('data-questions') || '[]'),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-questions': JSON.stringify(normalizeQuizQuestions(attrs.questions)),
        }),
      },
      shuffle: bool('data-shuffle', 'shuffle', false),
      allowCheck: bool('data-allow-check', 'allowCheck', true),
      allowSolution: bool('data-allow-solution', 'allowSolution', false),
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as QuizSaveMode;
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
    return [{ tag: 'div[data-type="quiz"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Lösungen) für HTML-/Markdown-Export und Druck.
    const a = node.attrs as QuizAttributes;
    const questions = quizAnswerableQuestions(normalizeQuizQuestions(a.questions));
    const children: any[] = [
      ['p', { class: 'quiz-title' }, ['strong', {}, a.title || 'Auswahlfragen']],
    ];
    if (a.instruction) children.push(['p', { class: 'quiz-instruction' }, a.instruction]);
    questions.forEach((q, i) => {
      children.push([
        'p',
        { class: 'quiz-question' },
        ['strong', {}, `${i + 1}. ${q.text}`],
        q.multiple ? ' (Mehrfachauswahl)' : '',
      ]);
      children.push([
        'ul',
        { class: 'quiz-options' },
        ...quizVisibleOptions(q).map((o, j) => ['li', {}, `☐ ${quizLetter(j)}) ${o.text}`]),
      ]);
    });
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'quiz', class: 'lt4-quiz' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    const a = node.attrs as QuizAttributes;
    return quizToPlainText(a.title, a.instruction, normalizeQuizQuestions(a.questions));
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
          'input, textarea, select, button, label, [data-quiz-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertQuiz:
        (opts = {}) =>
        ({ commands }) => {
          const { multiple, ...attrs } = opts;
          const quizId = createQuizId();
          this.storage.autoOpenId = quizId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              instruction: multiple
                ? 'Kreuze alle richtigen Antworten an.'
                : 'Kreuze die richtige Antwort an.',
              questions: [newQuizQuestion(!!multiple)],
              ...attrs,
              quizId,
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
        key: new PluginKey('lt4QuizIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.quizId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, quizId: createQuizId() } });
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
