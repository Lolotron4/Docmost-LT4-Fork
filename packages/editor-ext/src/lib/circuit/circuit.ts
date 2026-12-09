// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltungssimulator-Block ("circuit"): Bauteile auf einem Raster ziehen
 * und verbinden, Stromfluss animiert, Messgeräte, Logikgatter und
 * Bausteine (74xx und eigene). Optional Aufgaben (Werte berechnen,
 * Pegel, Wahrheitstabelle). Antworten in lt4_cloze_answers, keine Migration
 * für den Block selbst.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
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
} from '../science/science-common';
import {
  type CircuitChipDef,
  type CircuitElement,
  circuitToPlainText,
  normalizeChips,
  normalizeElements,
} from './circuit-model';
import { type CircuitQuestion, normalizeCircuitQuestions } from './circuit-task';
import { circuitExample } from './circuit-examples';

export interface CircuitAttributes {
  circuitId: string | null;
  title: string;
  prompt: string;
  elements: CircuitElement[];
  chips: Record<string, CircuitChipDef>;
  /** Größe der Zeichenfläche in Rasterpunkten */
  width: number;
  height: number;
  showCurrent: boolean;
  showVoltage: boolean;
  showValues: boolean;
  /** Zeitlupe: simulierte Sekunden je echter Sekunde */
  speed: number;
  /** Lesende dürfen die Schaltung ausprobieren (eigene Kopie) */
  allowExplore: boolean;
  /** Messgeräte und Messwerte für Lesende ausblenden */
  hideReadings: boolean;
  taskMode: boolean;
  questions: CircuitQuestion[];
  tolerance: number;
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
}

export interface CircuitOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    circuit: {
      insertCircuit: (opts?: Partial<CircuitAttributes> & { example?: string }) => ReturnType;
    };
  }
  interface Storage {
    circuit: { autoOpenId: string | null };
  }
}

export const Circuit = Node.create<CircuitOptions, { autoOpenId: string | null }>({
  name: 'circuit',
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
      circuitId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-circuit-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.circuitId ? { 'data-circuit-id': attrs.circuitId } : {}),
      },
      title: sciStrAttr('data-title', 'title'),
      prompt: sciStrAttr('data-prompt', 'prompt'),
      elements: sciJsonAttr<CircuitElement[]>('data-elements', 'elements', () => [], normalizeElements),
      chips: sciJsonAttr<Record<string, CircuitChipDef>>('data-chips', 'chips', () => ({}), (v) => normalizeChips(v)),
      width: sciNumAttr('data-width', 'width', 40),
      height: sciNumAttr('data-height', 'height', 22),
      showCurrent: sciBoolAttr('data-show-current', 'showCurrent', true),
      showVoltage: sciBoolAttr('data-show-voltage', 'showVoltage', true),
      showValues: sciBoolAttr('data-show-values', 'showValues', true),
      speed: sciNumAttr('data-speed', 'speed', 1),
      allowExplore: sciBoolAttr('data-allow-explore', 'allowExplore', true),
      hideReadings: sciBoolAttr('data-hide-readings', 'hideReadings', false),
      taskMode: sciBoolAttr('data-task-mode', 'taskMode', false),
      questions: sciJsonAttr<CircuitQuestion[]>('data-questions', 'questions', () => [], normalizeCircuitQuestions),
      tolerance: sciNumAttr('data-tolerance', 'tolerance', 2),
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
    return [{ tag: 'div[data-type="circuit"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'circuit', class: 'lt4-circuit' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, circuitToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return circuitToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-circuit-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertCircuit:
        (opts = {}) =>
        ({ commands }) => {
          const circuitId = createSciId();
          const { example, ...rest } = opts;
          const ex = circuitExample(example || 'series');
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: ex?.title ?? '',
              prompt: '',
              elements: ex?.elements ?? [],
              chips: {},
              width: ex?.width ?? 40,
              height: ex?.height ?? 22,
              showCurrent: true,
              showVoltage: true,
              showValues: true,
              speed: ex?.speed ?? 1,
              allowExplore: true,
              hideReadings: false,
              taskMode: false,
              questions: [],
              tolerance: 2,
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              ...rest,
              circuitId,
            },
          });
        },
    };
  },
});
