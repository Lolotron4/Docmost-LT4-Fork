// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Geometrie-Block ("geometry") für den Mathe-Unterricht: Konstruktionen mit
 * Punkten, Strecken, Geraden, Kreisen, Vielecken, Winkeln und Abbildungen,
 * dynamisch (freie Punkte lassen sich ziehen, alles Abhängige folgt).
 * Alles steht in den Attributen; über die gemeinsame Bearbeitung sehen alle
 * denselben Stand, ohne Tabelle und ohne Migration.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createGeoId,
  DEFAULT_GEO_SETTINGS,
  DEFAULT_GEO_VIEW,
  geometryToPlainText,
  type GeoObject,
  type GeoSettings,
  type GeoView,
} from './geometry-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface GeometryAttributes {
  geoId: string | null;
  title: string;
  objects: GeoObject[];
  view: GeoView;
  settings: GeoSettings;
}

export interface GeometryOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type GeometryStorage = {
  /** Nach dem Einfügen gleich mit dem Konstruieren beginnen (Werkzeug aktiv). */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    geometry: {
      insertGeometry: (opts?: Partial<GeometryAttributes>) => ReturnType;
    };
  }
  interface Storage {
    geometry: GeometryStorage;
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

export const Geometry = Node.create<GeometryOptions, GeometryStorage>({
  name: 'geometry',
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
      geoId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-geo-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.geoId ? { 'data-geo-id': attrs.geoId } : {}),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) => (attrs.title ? { 'data-title': String(attrs.title) } : {}),
      },
      objects: json<GeoObject[]>('data-objects', 'objects', () => []),
      view: json<GeoView>('data-view', 'view', () => ({ ...DEFAULT_GEO_VIEW })),
      settings: json<GeoSettings>('data-settings', 'settings', () => ({ ...DEFAULT_GEO_SETTINGS })),
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="geometry"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'geometry', class: 'lt4-geometry' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, geometryToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return geometryToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        const fieldDrag = lt4FieldDragStop(event);
        if (fieldDrag !== null) return fieldDrag;
        if (event.type === 'dragstart' || event.type === 'drop') return false;
        return !!target.closest?.('input, textarea, select, button, label, [data-geo-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertGeometry:
        (opts = {}) =>
        ({ commands }) => {
          const geoId = createGeoId();
          // Leere Zeichenfläche: gleich mit einem Werkzeug starten
          this.storage.autoOpenId = opts.objects?.length ? null : geoId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              objects: [],
              view: { ...DEFAULT_GEO_VIEW },
              settings: { ...DEFAULT_GEO_SETTINGS },
              ...opts,
              geoId,
            },
          });
        },
    };
  },
});
