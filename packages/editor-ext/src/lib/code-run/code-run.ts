// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ausführbarer Code-Block ("codeRun") für den Informatikunterricht: Python
 * (Pyodide) oder JavaScript, läuft im Browser der Person, die ausführt.
 * Code, Eingaben, Einstellungen und eine optionale Aufgabe ("erwartete
 * Ausgabe") stehen in den Attributen und wandern über die gemeinsame
 * Bearbeitung zu allen. Im HTML steht der Code als <pre><code>, damit Export
 * und Suche ihn als normalen Code sehen.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  CODE_RUN_STARTER,
  codeRunToPlainText,
  createCodeRunId,
  DEFAULT_CODE_RUN_SETTINGS,
  DEFAULT_CODE_RUN_TASK,
  normalizeCodeRunLanguage,
  type CodeRunLanguage,
  type CodeRunSettings,
  type CodeRunTask,
} from './code-run-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface CodeRunAttributes {
  codeId: string | null;
  title: string;
  language: CodeRunLanguage;
  code: string;
  /** Vorgegebene Eingaben für input()/prompt(), eine pro Zeile */
  stdin: string;
  settings: CodeRunSettings;
  task: CodeRunTask;
}

export interface CodeRunOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type CodeRunStorage = {
  /** Nach dem Einfügen gleich ins Code-Feld springen. */
  autoFocusId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    codeRun: {
      insertCodeRun: (opts?: Partial<CodeRunAttributes>) => ReturnType;
    };
  }
  interface Storage {
    codeRun: CodeRunStorage;
  }
}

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

export const CodeRun = Node.create<CodeRunOptions, CodeRunStorage>({
  name: 'codeRun',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },

  addStorage() {
    return { autoFocusId: null };
  },

  addAttributes() {
    return {
      codeId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-code-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.codeId ? { 'data-code-id': attrs.codeId } : {}),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) => (attrs.title ? { 'data-title': String(attrs.title) } : {}),
      },
      language: {
        default: 'python',
        parseHTML: (el: HTMLElement) => normalizeCodeRunLanguage(el.getAttribute('data-language')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-language': normalizeCodeRunLanguage(attrs.language) }),
      },
      code: {
        default: '',
        // Der Code steht als Text im <pre>, nicht doppelt als Attribut
        parseHTML: (el: HTMLElement) => el.querySelector('pre')?.textContent ?? '',
        renderHTML: () => ({}),
      },
      stdin: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-stdin') ?? '',
        renderHTML: (attrs: Record<string, any>) => (attrs.stdin ? { 'data-stdin': String(attrs.stdin) } : {}),
      },
      settings: json<CodeRunSettings>('data-settings', 'settings', () => ({ ...DEFAULT_CODE_RUN_SETTINGS })),
      task: json<CodeRunTask>('data-task', 'task', () => ({ ...DEFAULT_CODE_RUN_TASK })),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="codeRun"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const lang = normalizeCodeRunLanguage(node.attrs.language);
    return [
      'div',
      mergeAttributes({ 'data-type': 'codeRun', class: 'lt4-code-run' }, this.options.HTMLAttributes, HTMLAttributes),
      ['pre', {}, ['code', { class: `language-${lang}` }, String(node.attrs.code ?? '')]],
    ];
  },

  renderText({ node }) {
    const a = node.attrs as CodeRunAttributes;
    return codeRunToPlainText(a.title, a.language, a.code);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, label, [data-code-run-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertCodeRun:
        (opts = {}) =>
        ({ commands }) => {
          const codeId = createCodeRunId();
          const language = normalizeCodeRunLanguage(opts.language);
          this.storage.autoFocusId = codeId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              code: CODE_RUN_STARTER[language],
              stdin: '',
              settings: { ...DEFAULT_CODE_RUN_SETTINGS },
              task: { ...DEFAULT_CODE_RUN_TASK },
              ...opts,
              language,
              codeId,
            },
          });
        },
    };
  },
});
