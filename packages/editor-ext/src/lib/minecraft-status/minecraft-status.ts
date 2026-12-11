// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Minecraft-Server-Status-Block ("minecraftStatus"): zeigt live, ob ein
 * Minecraft-Server (Java oder Bedrock) läuft, wie viele spielen, wer online
 * ist, MOTD und Version. Gespeichert werden nur Adresse und Anzeige-Optionen;
 * der Status wird beim Ansehen abgefragt (LT4-Server bzw. LT4-Docs-App).
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  type McEdition,
  MC_REFRESH_CHOICES_SEC,
  clampMcPort,
  createMcBlockId,
  mcStatusToPlainText,
  normalizeMcEdition,
} from './minecraft-status-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface MinecraftStatusAttributes {
  blockId: string | null;
  title: string;
  host: string;
  /** 0 = Standard (Java: SRV-Eintrag oder 25565, Bedrock: 19132) */
  port: number;
  edition: McEdition;
  showPlayers: boolean;
  showNames: boolean;
  showMotd: boolean;
  showVersion: boolean;
  showAddress: boolean;
  /** Automatisch neu prüfen (Sekunden, 0 = nur per Knopf) */
  refreshSec: number;
}

export interface MinecraftStatusOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
  /** Nur öffentliche Freigaben: Seite, über die der Status geholt wird */
  sharePageId: string | null;
}

export type MinecraftStatusStorage = {
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    minecraftStatus: {
      insertMinecraftStatus: (opts?: Partial<MinecraftStatusAttributes>) => ReturnType;
    };
  }
  interface Storage {
    minecraftStatus: MinecraftStatusStorage;
  }
}

const bool = (attr: string, key: string, def: boolean) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attr);
    return v === null ? def : v !== 'false';
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(attrs[key] !== false) }),
});

const str = (attr: string, key: string) => ({
  default: '',
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? '',
  renderHTML: (attrs: Record<string, any>) => (attrs[key] ? { [attr]: String(attrs[key]) } : {}),
});

export function normalizeRefreshSec(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return MC_REFRESH_CHOICES_SEC.reduce((best, c) => (Math.abs(c - n) < Math.abs(best - n) ? c : best));
}

export const MinecraftStatus = Node.create<MinecraftStatusOptions, MinecraftStatusStorage>({
  name: 'minecraftStatus',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,

  addOptions() {
    return { HTMLAttributes: {}, view: null, sharePageId: null };
  },

  addStorage() {
    return { autoOpenId: null };
  },

  addAttributes() {
    return {
      blockId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-block-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.blockId ? { 'data-block-id': attrs.blockId } : {},
      },
      title: str('data-title', 'title'),
      host: str('data-host', 'host'),
      port: {
        default: 0,
        parseHTML: (el: HTMLElement) => clampMcPort(el.getAttribute('data-port')),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.port ? { 'data-port': String(clampMcPort(attrs.port)) } : {},
      },
      edition: {
        default: 'java',
        parseHTML: (el: HTMLElement) => normalizeMcEdition(el.getAttribute('data-edition')),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-edition': normalizeMcEdition(attrs.edition),
        }),
      },
      showPlayers: bool('data-show-players', 'showPlayers', true),
      showNames: bool('data-show-names', 'showNames', true),
      showMotd: bool('data-show-motd', 'showMotd', true),
      showVersion: bool('data-show-version', 'showVersion', true),
      showAddress: bool('data-show-address', 'showAddress', true),
      refreshSec: {
        default: 60,
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-refresh');
          return v === null ? 60 : normalizeRefreshSec(v);
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-refresh': String(normalizeRefreshSec(attrs.refreshSec)),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="minecraftStatus"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'minecraftStatus', class: 'lt4-minecraft-status' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ['p', {}, mcStatusToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return mcStatusToPlainText(node.attrs as any);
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
        return !!target.closest?.('input, textarea, select, button, label, a, [data-mc-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertMinecraftStatus:
        (opts = {}) =>
        ({ commands }) => {
          const blockId = createMcBlockId();
          this.storage.autoOpenId = blockId;
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: '',
              host: '',
              port: 0,
              edition: 'java',
              showPlayers: true,
              showNames: true,
              showMotd: true,
              showVersion: true,
              showAddress: true,
              refreshSec: 60,
              ...opts,
              blockId,
            },
          });
        },
    };
  },
});
