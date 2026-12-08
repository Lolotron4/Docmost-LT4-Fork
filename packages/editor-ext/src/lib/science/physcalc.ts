// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Physik-Block ("physcalc"): Formelrechner mit Einheiten oder
 * Einheitenrechner, jeweils optional mit Aufgaben (Ergebnis eingeben).
 * Antworten in lt4_cloze_answers, keine Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  normalizePhysKind,
  normalizePhysVars,
  normalizeTolerance,
  physCalcToPlainText,
  physPreset,
  type PhysKind,
  type PhysVar,
} from './physcalc-utils';
import {
  createSciId,
  normalizeSciSaveMode,
  sciBoolAttr,
  sciGroupIdsAttr,
  sciJsonAttr,
  sciNumAttr,
  sciStopEvent,
  sciStrAttr,
  type SciSaveMode,
} from './science-common';

export interface PhysCalcAttributes {
  physId: string | null;
  title: string;
  prompt: string;
  kind: PhysKind;
  formula: string;
  variables: PhysVar[];
  unknown: string;
  allowChooseUnknown: boolean;
  tasks: string;
  conversions: string;
  taskMode: boolean;
  tolerance: number;
  sigDigits: number;
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
}

export interface PhysCalcOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    physcalc: {
      insertPhysCalc: (opts?: Partial<PhysCalcAttributes>) => ReturnType;
    };
  }
  interface Storage {
    physcalc: { autoOpenId: string | null };
  }
}

export const PhysCalc = Node.create<PhysCalcOptions, { autoOpenId: string | null }>({
  name: 'physcalc',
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
      physId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-phys-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.physId ? { 'data-phys-id': attrs.physId } : {}),
      },
      title: sciStrAttr('data-title', 'title'),
      prompt: sciStrAttr('data-prompt', 'prompt'),
      kind: {
        default: 'formula',
        parseHTML: (el: HTMLElement) => normalizePhysKind(el.getAttribute('data-kind')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-kind': normalizePhysKind(attrs.kind) }),
      },
      formula: sciStrAttr('data-formula', 'formula'),
      variables: sciJsonAttr<PhysVar[]>('data-variables', 'variables', () => [], normalizePhysVars),
      unknown: sciStrAttr('data-unknown', 'unknown'),
      allowChooseUnknown: sciBoolAttr('data-allow-choose-unknown', 'allowChooseUnknown', true),
      tasks: sciStrAttr('data-tasks', 'tasks'),
      conversions: sciStrAttr('data-conversions', 'conversions'),
      taskMode: sciBoolAttr('data-task-mode', 'taskMode', false),
      tolerance: {
        default: 2,
        parseHTML: (el: HTMLElement) => normalizeTolerance(el.getAttribute('data-tolerance')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-tolerance': String(normalizeTolerance(attrs.tolerance)) }),
      },
      sigDigits: sciNumAttr('data-sig-digits', 'sigDigits', 4),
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
    return [{ tag: 'div[data-type="physcalc"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'physcalc', class: 'lt4-physcalc' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, physCalcToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return physCalcToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-sci-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertPhysCalc:
        (opts = {}) =>
        ({ commands }) => {
          const physId = createSciId();
          const preset = opts.kind === 'convert' ? null : physPreset('newton');
          this.storage.autoOpenId = opts.formula || opts.conversions ? null : physId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              prompt: '',
              kind: 'formula',
              formula: preset?.formula ?? '',
              variables: preset?.variables ?? [],
              unknown: preset?.unknown ?? '',
              allowChooseUnknown: true,
              tasks: '',
              conversions: opts.kind === 'convert' ? '72 km/h -> m/s\n1,5 kWh -> J\n20 °C -> K' : '',
              taskMode: false,
              tolerance: 2,
              sigDigits: 4,
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              ...opts,
              physId,
            },
          });
        },
    };
  },
});
