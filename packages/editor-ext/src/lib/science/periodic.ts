// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Periodensystem ("periodic"): interaktive Tabelle mit Färbung nach
 * Kategorie, Zustand oder Elektronegativität, hervorgehobenen Elementen und
 * Detailansicht (Masse, Elektronenkonfiguration, Schalen). Keine Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { createSciId, sciBoolAttr, sciJsonAttr, sciStopEvent, sciStrAttr } from './science-common';
import { ELEMENT_BY_SYMBOL } from './elements';

export type PeriodicColorBy = 'category' | 'state' | 'en' | 'none';

export interface PeriodicAttributes {
  periodicId: string | null;
  title: string;
  colorBy: PeriodicColorBy;
  highlight: string[];
  mainGroupsOnly: boolean;
  showMass: boolean;
  showNames: boolean;
}

export interface PeriodicOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    periodic: {
      insertPeriodic: (opts?: Partial<PeriodicAttributes>) => ReturnType;
    };
  }
}

export const normalizeColorBy = (raw: unknown): PeriodicColorBy =>
  raw === 'state' || raw === 'en' || raw === 'none' ? raw : 'category';

export const normalizeHighlight = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x) => typeof x === 'string' && ELEMENT_BY_SYMBOL[x]).slice(0, 118) : [];

export function periodicToPlainText(attrs: Partial<PeriodicAttributes>): string {
  const hl = normalizeHighlight(attrs.highlight);
  return `${attrs.title || 'Periodensystem'}${hl.length ? ` (${hl.join(', ')})` : ''}`;
}

export const Periodic = Node.create<PeriodicOptions>({
  name: 'periodic',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },

  addAttributes() {
    return {
      periodicId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-periodic-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.periodicId ? { 'data-periodic-id': attrs.periodicId } : {}),
      },
      title: sciStrAttr('data-title', 'title'),
      colorBy: {
        default: 'category',
        parseHTML: (el: HTMLElement) => normalizeColorBy(el.getAttribute('data-color-by')),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-color-by': normalizeColorBy(attrs.colorBy) }),
      },
      highlight: sciJsonAttr<string[]>('data-highlight', 'highlight', () => [], normalizeHighlight),
      mainGroupsOnly: sciBoolAttr('data-main-groups-only', 'mainGroupsOnly', false),
      showMass: sciBoolAttr('data-show-mass', 'showMass', true),
      showNames: sciBoolAttr('data-show-names', 'showNames', false),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="periodic"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'periodic', class: 'lt4-periodic' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, periodicToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return periodicToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-sci-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertPeriodic:
        (opts = {}) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              colorBy: 'category',
              highlight: [],
              mainGroupsOnly: false,
              showMass: true,
              showNames: false,
              ...opts,
              periodicId: createSciId(),
            },
          }),
    };
  },
});
