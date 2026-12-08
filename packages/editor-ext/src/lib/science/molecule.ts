// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Molekül ("molecule"): Strukturformel aus SMILES (Skelett- oder
 * Valenzstrichformel), Summenformel, molare Masse und optional eine Aufgabe
 * (Name oder Summenformel angeben). Keine Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { moleculeToPlainText, normalizeMoleculeTask, type MoleculeTask } from './molecule-utils';
import {
  createSciId,
  normalizeSciSaveMode,
  sciBoolAttr,
  sciGroupIdsAttr,
  sciNumAttr,
  sciStopEvent,
  sciStrAttr,
  type SciSaveMode,
} from './science-common';

export interface MoleculeAttributes {
  moleculeId: string | null;
  smiles: string;
  name: string;
  caption: string;
  showName: boolean;
  showFormula: boolean;
  showMass: boolean;
  explicitAtoms: boolean;
  /** Höhe der Zeichnung in px */
  height: number;
  task: MoleculeTask;
  acceptedNames: string;
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
}

export interface MoleculeOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    molecule: {
      insertMolecule: (opts?: Partial<MoleculeAttributes>) => ReturnType;
    };
  }
  interface Storage {
    molecule: { autoOpenId: string | null };
  }
}

export const Molecule = Node.create<MoleculeOptions, { autoOpenId: string | null }>({
  name: 'molecule',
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
      moleculeId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-molecule-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.moleculeId ? { 'data-molecule-id': attrs.moleculeId } : {}),
      },
      smiles: sciStrAttr('data-smiles', 'smiles'),
      name: sciStrAttr('data-name', 'name'),
      caption: sciStrAttr('data-caption', 'caption'),
      showName: sciBoolAttr('data-show-name', 'showName', true),
      showFormula: sciBoolAttr('data-show-formula', 'showFormula', true),
      showMass: sciBoolAttr('data-show-mass', 'showMass', false),
      explicitAtoms: sciBoolAttr('data-explicit-atoms', 'explicitAtoms', false),
      height: sciNumAttr('data-height', 'height', 220),
      task: {
        default: 'none',
        parseHTML: (el: HTMLElement) => normalizeMoleculeTask(el.getAttribute('data-task')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-task': normalizeMoleculeTask(attrs.task) }),
      },
      acceptedNames: sciStrAttr('data-accepted-names', 'acceptedNames'),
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
    return [{ tag: 'div[data-type="molecule"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'molecule', class: 'lt4-molecule' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, moleculeToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return moleculeToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-sci-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertMolecule:
        (opts = {}) =>
        ({ commands }) => {
          const moleculeId = createSciId();
          this.storage.autoOpenId = opts.smiles ? null : moleculeId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              smiles: 'CCO',
              name: 'Ethanol',
              caption: '',
              showName: true,
              showFormula: true,
              showMass: false,
              explicitAtoms: false,
              height: 220,
              task: 'none',
              acceptedNames: '',
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              ...opts,
              moleculeId,
            },
          });
        },
    };
  },
});
