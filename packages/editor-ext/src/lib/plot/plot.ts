// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Funktionen-Block ("plot") für den Mathe-Unterricht: zeichnet Funktionen
 * (linear, quadratisch, trigonometrisch …) in ein Koordinatensystem, mit
 * Schiebereglern für Parameter, besonderen Punkten und Wertetabelle.
 * Alles steht in den Attributen; über die gemeinsame Bearbeitung sehen alle
 * denselben Stand, ohne Tabelle und ohne Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createPlotId,
  DEFAULT_PLOT_SETTINGS,
  DEFAULT_PLOT_TASK,
  DEFAULT_PLOT_VIEW,
  PLOT_COLORS,
  plotToPlainText,
  type PlotFunction,
  type PlotParam,
  type PlotPoint,
  type PlotSettings,
  type PlotTask,
  type PlotView,
} from './plot-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface PlotAttributes {
  plotId: string | null;
  title: string;
  functions: PlotFunction[];
  params: PlotParam[];
  points: PlotPoint[];
  view: PlotView;
  settings: PlotSettings;
  /** Aufgabenmodus (gilt, sobald eine Funktion als gesucht markiert ist) */
  task: PlotTask;
}

export interface PlotOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type PlotStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich die Einstellungen öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    plot: {
      insertPlot: (opts?: Partial<PlotAttributes>) => ReturnType;
    };
  }
  interface Storage {
    plot: PlotStorage;
  }
}

/** JSON-Attribut, im HTML als data-*-Text gespeichert. */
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

export const Plot = Node.create<PlotOptions, PlotStorage>({
  name: 'plot',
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
      plotId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-plot-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.plotId ? { 'data-plot-id': attrs.plotId } : {}),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) => (attrs.title ? { 'data-title': String(attrs.title) } : {}),
      },
      functions: json<PlotFunction[]>('data-functions', 'functions', () => []),
      params: json<PlotParam[]>('data-params', 'params', () => []),
      points: json<PlotPoint[]>('data-points', 'points', () => []),
      view: json<PlotView>('data-view', 'view', () => ({ ...DEFAULT_PLOT_VIEW })),
      settings: json<PlotSettings>('data-settings', 'settings', () => ({ ...DEFAULT_PLOT_SETTINGS })),
      task: json<PlotTask>('data-task', 'task', () => ({ ...DEFAULT_PLOT_TASK })),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="plot"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'plot', class: 'lt4-plot' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, plotToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return plotToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, label, [data-plot-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertPlot:
        (opts = {}) =>
        ({ commands }) => {
          const plotId = createPlotId();
          // Leerer Block: Einstellungen öffnen; Vorlagen (mit Funktionen) nicht
          this.storage.autoOpenId = opts.functions ? null : plotId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              functions: [{ id: createPlotId(), expr: 'f(x) = 0,5x + 1', color: PLOT_COLORS[0] }],
              params: [],
              points: [],
              view: { ...DEFAULT_PLOT_VIEW },
              settings: { ...DEFAULT_PLOT_SETTINGS },
              task: { ...DEFAULT_PLOT_TASK },
              ...opts,
              plotId,
            },
          });
        },
    };
  },
});
