// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Timer-Block ("timer") für Arbeitsphasen: Countdown mit fester Dauer, den
 * Schreibberechtigte starten, pausieren und zurücksetzen, oder Countdown bis
 * zu einem Termin. Der Zustand steht in den Attributen; dadurch sehen alle,
 * die die Seite offen haben, über die gemeinsame Bearbeitung denselben Stand.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  clampTimerSec,
  createTimerId,
  defaultTimerTarget,
  timerToPlainText,
  type TimerMode,
  type TimerState,
  type TimerStatus,
} from './timer-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface TimerAttributes extends TimerState {
  timerId: string | null;
  title: string;
  /** Gong am Ende */
  sound: boolean;
}

export interface TimerOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type TimerStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich die Einstellungen öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    timer: {
      insertTimer: (opts?: Partial<TimerAttributes>) => ReturnType;
    };
  }
  interface Storage {
    timer: TimerStorage;
  }
}

const num = (attr: string, key: string, def: number) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = Number(el.getAttribute(attr));
    return Number.isFinite(v) && el.getAttribute(attr) !== null ? v : def;
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(Number(attrs[key]) || 0) }),
});

export const Timer = Node.create<TimerOptions, TimerStorage>({
  name: 'timer',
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
      timerId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-timer-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.timerId ? { 'data-timer-id': attrs.timerId } : {},
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.title ? { 'data-title': String(attrs.title) } : {},
      },
      mode: {
        default: 'duration',
        parseHTML: (el: HTMLElement): TimerMode =>
          el.getAttribute('data-mode') === 'until' ? 'until' : 'duration',
        renderHTML: (attrs: Record<string, any>) => ({ 'data-mode': attrs.mode || 'duration' }),
      },
      durationSec: num('data-duration', 'durationSec', 600),
      targetAt: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-target') ?? '',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.targetAt ? { 'data-target': String(attrs.targetAt) } : {},
      },
      status: {
        default: 'idle',
        parseHTML: (el: HTMLElement): TimerStatus => {
          const v = el.getAttribute('data-status');
          return v === 'running' || v === 'paused' ? v : 'idle';
        },
        renderHTML: (attrs: Record<string, any>) => ({ 'data-status': attrs.status || 'idle' }),
      },
      endsAt: num('data-ends-at', 'endsAt', 0),
      remainingMs: num('data-remaining', 'remainingMs', 0),
      sound: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-sound') !== 'false',
        renderHTML: (attrs: Record<string, any>) => ({ 'data-sound': String(attrs.sound !== false) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="timer"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as TimerAttributes;
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'timer', class: 'lt4-timer' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ['p', {}, timerToPlainText(a.title, a)],
    ];
  },

  renderText({ node }) {
    const a = node.attrs as TimerAttributes;
    return timerToPlainText(a.title, a);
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
        return !!target.closest?.('input, textarea, select, button, label, [data-timer-interactive]');
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertTimer:
        (opts = {}) =>
        ({ commands }) => {
          const timerId = createTimerId();
          this.storage.autoOpenId = timerId;
          const until = opts.mode === 'until';
          return commands.insertContent({
            type: this.name,
            attrs: {
              title: until ? 'Countdown' : 'Arbeitsphase',
              mode: until ? 'until' : 'duration',
              durationSec: 600,
              targetAt: until ? defaultTimerTarget() : '',
              status: 'idle',
              endsAt: 0,
              remainingMs: 0,
              sound: true,
              ...opts,
              ...(opts.durationSec ? { durationSec: clampTimerSec(opts.durationSec) } : {}),
              timerId,
            },
          });
        },
    };
  },
});
