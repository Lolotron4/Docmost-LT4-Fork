// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenaufgaben-Block ("mathtask"): Aufgaben mit Zufallszahlen, die jede
 * Person (bzw. Gruppe) anders, aber dauerhaft gleich sieht. Alles steht in
 * den Attributen, die Antworten speichert der Server wie bei Lückentext und
 * Auswahlfragen (lt4_cloze_answers), keine Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createMathTaskId,
  defaultMathQuestion,
  defaultMathVar,
  mathTaskToPlainText,
  normalizeMathQuestions,
  normalizeMathVars,
  normalizeRounds,
  normalizeMathSaveMode,
  type MathQuestion,
  type MathTaskSaveMode,
  type MathVar,
} from './mathtask-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface MathTaskAttributes {
  mathTaskId: string | null;
  title: string;
  /** Arbeitsauftrag über den Aufgaben */
  prompt: string;
  variables: MathVar[];
  /** Bedingungen, eine pro Zeile */
  conditions: string;
  questions: MathQuestion[];
  /** Durchgänge: alle Aufgaben so oft mit neuen Zahlen */
  rounds: number;
  saveMode: MathTaskSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
  /** Lesende dürfen sich neue Zahlen geben lassen (Antworten werden geleert) */
  allowNewNumbers: boolean;
}

export interface MathTaskOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type MathTaskStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich die Einstellungen öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mathtask: {
      insertMathTask: (opts?: Partial<MathTaskAttributes>) => ReturnType;
    };
  }
  interface Storage {
    mathtask: MathTaskStorage;
  }
}

const json = <T,>(attr: string, key: string, def: () => T, normalize: (v: unknown) => T) => ({
  default: def(),
  parseHTML: (el: HTMLElement) => {
    const raw = el.getAttribute(attr);
    if (!raw) return def();
    try {
      return normalize(JSON.parse(raw));
    } catch {
      return def();
    }
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: JSON.stringify(attrs[key] ?? def()) }),
});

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

/** Startinhalt: kleine Plus-Aufgabe. */
export function newMathTaskContent(): Pick<MathTaskAttributes, 'variables' | 'questions'> {
  return {
    variables: [
      { ...defaultMathVar('a'), min: 10, max: 99 },
      { ...defaultMathVar('b'), min: 10, max: 99 },
    ],
    questions: [{ ...defaultMathQuestion(), text: '{a} + {b} =', answer: 'a + b' }],
  };
}

export const MathTask = Node.create<MathTaskOptions, MathTaskStorage>({
  name: 'mathtask',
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
      mathTaskId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-mathtask-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.mathTaskId ? { 'data-mathtask-id': attrs.mathTaskId } : {},
      },
      title: str('data-title', 'title'),
      prompt: str('data-prompt', 'prompt'),
      variables: json<MathVar[]>('data-variables', 'variables', () => [], normalizeMathVars),
      conditions: str('data-conditions', 'conditions'),
      questions: json<MathQuestion[]>('data-questions', 'questions', () => [], normalizeMathQuestions),
      rounds: {
        default: 1,
        parseHTML: (el: HTMLElement) => normalizeRounds(el.getAttribute('data-rounds')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-rounds': String(normalizeRounds(attrs.rounds)) }),
      },
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => normalizeMathSaveMode(el.getAttribute('data-save-mode')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-save-mode': normalizeMathSaveMode(attrs.saveMode) }),
      },
      groupIds: json<string[]>('data-group-ids', 'groupIds', () => [], (v) =>
        Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [],
      ),
      allowCheck: bool('data-allow-check', 'allowCheck', true),
      allowSolution: bool('data-allow-solution', 'allowSolution', false),
      allowNewNumbers: bool('data-allow-new-numbers', 'allowNewNumbers', false),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="mathtask"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'mathtask', class: 'lt4-mathtask' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, mathTaskToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return mathTaskToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, label, [data-mathtask-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertMathTask:
        (opts = {}) =>
        ({ commands }) => {
          const mathTaskId = createMathTaskId();
          // Leerer Block: Einstellungen öffnen; Vorlagen (mit Aufgaben) nicht
          this.storage.autoOpenId = opts.questions ? null : mathTaskId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              prompt: '',
              conditions: '',
              rounds: 1,
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              allowNewNumbers: false,
              ...newMathTaskContent(),
              ...opts,
              mathTaskId,
            },
          });
        },
    };
  },
});
