// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Reaktionsgleichungen ("chemeq"): schön gesetzte Gleichungen mit Atombilanz,
 * automatischem Ausgleichen, molaren Massen, Stoffmengen-Rechner und
 * Aufgaben (Koeffizienten eintragen). Antworten wie bei Lückentext in
 * lt4_cloze_answers, keine Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { chemEqToPlainText, defaultChemEqItem, normalizeChemEqItems, type ChemEqItem } from './chemeq-utils';
import {
  createSciId,
  normalizeSciSaveMode,
  sciBoolAttr,
  sciGroupIdsAttr,
  sciJsonAttr,
  sciStopEvent,
  sciStrAttr,
  type SciSaveMode,
} from './science-common';

export interface ChemEqAttributes {
  chemEqId: string | null;
  title: string;
  prompt: string;
  equations: ChemEqItem[];
  showBalance: boolean;
  showMolarMass: boolean;
  showStoich: boolean;
  requireMinimal: boolean;
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
}

export interface ChemEqOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    chemeq: {
      insertChemEq: (opts?: Partial<ChemEqAttributes>) => ReturnType;
    };
  }
  interface Storage {
    chemeq: { autoOpenId: string | null };
  }
}

export const ChemEq = Node.create<ChemEqOptions, { autoOpenId: string | null }>({
  name: 'chemeq',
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
      chemEqId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-chemeq-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.chemEqId ? { 'data-chemeq-id': attrs.chemEqId } : {}),
      },
      title: sciStrAttr('data-title', 'title'),
      prompt: sciStrAttr('data-prompt', 'prompt'),
      equations: sciJsonAttr<ChemEqItem[]>('data-equations', 'equations', () => [], normalizeChemEqItems),
      showBalance: sciBoolAttr('data-show-balance', 'showBalance', true),
      showMolarMass: sciBoolAttr('data-show-molar-mass', 'showMolarMass', false),
      showStoich: sciBoolAttr('data-show-stoich', 'showStoich', false),
      requireMinimal: sciBoolAttr('data-require-minimal', 'requireMinimal', true),
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => normalizeSciSaveMode(el.getAttribute('data-save-mode')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-save-mode': normalizeSciSaveMode(attrs.saveMode) }),
      },
      groupIds: sciGroupIdsAttr(),
      allowCheck: sciBoolAttr('data-allow-check', 'allowCheck', true),
      allowSolution: sciBoolAttr('data-allow-solution', 'allowSolution', false),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="chemeq"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'chemeq', class: 'lt4-chemeq' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, chemEqToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return chemEqToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-sci-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertChemEq:
        (opts = {}) =>
        ({ commands }) => {
          const chemEqId = createSciId();
          this.storage.autoOpenId = opts.equations ? null : chemEqId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              prompt: '',
              equations: [defaultChemEqItem('2 H2 + O2 -> 2 H2O')],
              showBalance: true,
              showMolarMass: false,
              showStoich: false,
              requireMinimal: true,
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              ...opts,
              chemEqId,
            },
          });
        },
    };
  },
});
