// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator-Block ("network", Lernfeld 5): Geräte platzieren und
 * verkabeln, IP-Adressen, Gateway, DNS, DHCP und Routen einstellen, Ping/
 * Traceroute in einer Konsole. Optional Aufgaben (Subnetting, Erreichbarkeit
 * herstellen, Ping vorhersagen). Erweitert (ab 2. Lehrjahr): VLANs und IPv6.
 * Antworten in lt4_cloze_answers, keine Migration.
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
import { type NetDevice, type NetLink, networkToPlainText, normalizeNetDevices, normalizeNetLinks } from './network-model';
import { type NetQuestion, normalizeNetQuestions } from './network-task';
import { networkExample } from './network-examples';

export interface NetworkAttributes {
  networkId: string | null;
  title: string;
  prompt: string;
  devices: NetDevice[];
  links: NetLink[];
  /** Zeichenfläche in Pixeln */
  width: number;
  height: number;
  /** Adressen an den Geräten anzeigen */
  showAddresses: boolean;
  /** Erweiterte Funktionen (VLANs, IPv6) – ab 2. Lehrjahr */
  advanced: boolean;
  /** Lesende dürfen die Konsole (ping, ipconfig …) benutzen */
  allowTerminal: boolean;
  /** Lesende sehen die Konfiguration der Geräte */
  allowInspect: boolean;
  taskMode: boolean;
  questions: NetQuestion[];
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
}

export interface NetworkOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    network: {
      insertNetwork: (opts?: Partial<NetworkAttributes> & { example?: string }) => ReturnType;
    };
  }
}

export const Network = Node.create<NetworkOptions, { autoOpenId: string | null }>({
  name: 'network',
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
      networkId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-network-id'),
        renderHTML: (attrs: Record<string, any>) => (attrs.networkId ? { 'data-network-id': attrs.networkId } : {}),
      },
      title: sciStrAttr('data-title', 'title'),
      prompt: sciStrAttr('data-prompt', 'prompt'),
      devices: sciJsonAttr<NetDevice[]>('data-devices', 'devices', () => [], normalizeNetDevices),
      links: sciJsonAttr<NetLink[]>('data-links', 'links', () => [], (v) => (Array.isArray(v) ? (v as NetLink[]) : [])),
      width: sciNumAttr('data-width', 'width', 900),
      height: sciNumAttr('data-height', 'height', 460),
      showAddresses: sciBoolAttr('data-show-addresses', 'showAddresses', true),
      advanced: sciBoolAttr('data-advanced', 'advanced', false),
      allowTerminal: sciBoolAttr('data-allow-terminal', 'allowTerminal', true),
      allowInspect: sciBoolAttr('data-allow-inspect', 'allowInspect', true),
      taskMode: sciBoolAttr('data-task-mode', 'taskMode', false),
      questions: sciJsonAttr<NetQuestion[]>('data-questions', 'questions', () => [], normalizeNetQuestions),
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
    return [{ tag: 'div[data-type="network"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': 'network', class: 'lt4-network' }, this.options.HTMLAttributes, HTMLAttributes),
      ['p', {}, networkToPlainText(node.attrs as any)],
    ];
  },

  renderText({ node }) {
    return networkToPlainText(node.attrs as any);
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view, {
      stopEvent: sciStopEvent('data-network-interactive'),
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertNetwork:
        (opts = {}) =>
        ({ commands }) => {
          const networkId = createSciId();
          const { example, ...rest } = opts;
          const ex = networkExample(example || 'lan');
          const devices = normalizeNetDevices(ex.devices);
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: ex.title,
              prompt: '',
              devices,
              links: normalizeNetLinks(ex.links, devices),
              width: ex.width ?? 900,
              height: ex.height ?? 460,
              showAddresses: true,
              advanced: !!ex.advanced,
              allowTerminal: true,
              allowInspect: true,
              taskMode: false,
              questions: [],
              saveMode: 'person',
              groupIds: [],
              allowCheck: true,
              allowSolution: false,
              ...rest,
              networkId,
            },
          });
        },
    };
  },
});
