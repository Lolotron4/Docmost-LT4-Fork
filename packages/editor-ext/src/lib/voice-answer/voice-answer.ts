// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sprachaufnahme-Block ("voiceAnswer"): Lernende nehmen eine mündliche Antwort
 * auf (z. B. Aussprache, Vokabeln, kurzer Vortrag) und geben sie ab. Wer die
 * Seite bearbeiten darf, hört die Aufnahmen an, gibt Feedback und Punkte.
 * Optional gibt es einen Text zum Nachsprechen, den sich Lernende vorlesen
 * lassen können (Sprachausgabe des Browsers).
 *
 * Aufnahmen, Feedback und Punkte liegen NICHT im Dokument, sondern in
 * lt4_voice_answers bzw. als Audiodatei im Dateispeicher.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  createVoiceId,
  normalizeVoiceLang,
  VOICE_DEFAULT_SECONDS,
  VOICE_SAVE_MODES,
  VOICE_SOLUTION_MODES,
  voiceMaxAttempts,
  voiceMaxPoints,
  voiceMaxSeconds,
  voiceToPlainText,
  type VoiceSaveMode,
  type VoiceSolutionMode,
} from './voice-answer-utils';
import { lt4FieldDragStop } from '../lt4-field-drag';

export interface VoiceAnswerAttributes {
  voiceId: string | null;
  title: string;
  /** Aufgabenstellung */
  question: string;
  /** Optionaler Text zum Nachsprechen/Vorlesen */
  promptText: string;
  /** Sprache des Textes (BCP-47, '' = Oberfläche) – für Vorlesen */
  promptLang: string;
  /** Lernende dürfen sich den Text vorlesen lassen */
  allowListen: boolean;
  /** Längste Aufnahme in Sekunden */
  maxSeconds: number;
  /** 0 = beliebig oft neu aufnehmen */
  maxAttempts: number;
  /** 0 = ohne Punkte (nur Feedback) */
  maxPoints: number;
  /** Erwartungshorizont/Hinweise für die Lehrkraft */
  sampleSolution: string;
  solutionMode: VoiceSolutionMode;
  saveMode: VoiceSaveMode;
  groupIds: string[];
}

export interface VoiceAnswerOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export type VoiceAnswerStorage = {
  /** Nach dem Einfügen per Slash-Befehl gleich den Bearbeiten-Dialog öffnen. */
  autoOpenId: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    voiceAnswer: {
      insertVoiceAnswer: (attrs?: Partial<VoiceAnswerAttributes>) => ReturnType;
    };
  }
  interface Storage {
    voiceAnswer: VoiceAnswerStorage;
  }
}

const str = (attr: string, key: string) => ({
  default: '',
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? '',
  renderHTML: (attrs: Record<string, any>) => (attrs[key] ? { [attr]: String(attrs[key]) } : {}),
});

export const VoiceAnswer = Node.create<VoiceAnswerOptions, VoiceAnswerStorage>({
  name: 'voiceAnswer',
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
      voiceId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-voice-id'),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.voiceId ? { 'data-voice-id': attrs.voiceId } : {},
      },
      title: str('data-title', 'title'),
      question: str('data-question', 'question'),
      promptText: str('data-prompt-text', 'promptText'),
      promptLang: {
        default: '',
        parseHTML: (el: HTMLElement) => normalizeVoiceLang(el.getAttribute('data-prompt-lang')),
        renderHTML: (attrs: Record<string, any>) =>
          attrs.promptLang ? { 'data-prompt-lang': normalizeVoiceLang(attrs.promptLang) } : {},
      },
      allowListen: {
        default: true,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-allow-listen') !== 'false',
        renderHTML: (attrs: Record<string, any>) =>
          attrs.allowListen === false ? { 'data-allow-listen': 'false' } : {},
      },
      maxSeconds: {
        default: VOICE_DEFAULT_SECONDS,
        parseHTML: (el: HTMLElement) =>
          voiceMaxSeconds({ maxSeconds: el.getAttribute('data-max-seconds') ?? VOICE_DEFAULT_SECONDS }),
        renderHTML: (attrs: Record<string, any>) => ({
          'data-max-seconds': String(voiceMaxSeconds(attrs)),
        }),
      },
      maxAttempts: {
        default: 0,
        parseHTML: (el: HTMLElement) => voiceMaxAttempts({ maxAttempts: el.getAttribute('data-max-attempts') }),
        renderHTML: (attrs: Record<string, any>) => {
          const v = voiceMaxAttempts(attrs);
          return v ? { 'data-max-attempts': String(v) } : {};
        },
      },
      maxPoints: {
        default: 0,
        parseHTML: (el: HTMLElement) => voiceMaxPoints({ maxPoints: el.getAttribute('data-max-points') }),
        renderHTML: (attrs: Record<string, any>) => ({ 'data-max-points': String(voiceMaxPoints(attrs)) }),
      },
      sampleSolution: str('data-sample-solution', 'sampleSolution'),
      solutionMode: {
        default: 'afterGrading',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-solution-mode') as VoiceSolutionMode;
          return VOICE_SOLUTION_MODES.includes(v) ? v : 'afterGrading';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-solution-mode': attrs.solutionMode || 'afterGrading',
        }),
      },
      saveMode: {
        default: 'person',
        parseHTML: (el: HTMLElement) => {
          const v = el.getAttribute('data-save-mode') as VoiceSaveMode;
          return VOICE_SAVE_MODES.includes(v) ? v : 'person';
        },
        renderHTML: (attrs: Record<string, any>) => ({
          'data-save-mode': attrs.saveMode || 'person',
        }),
      },
      groupIds: {
        default: [],
        parseHTML: (el: HTMLElement) =>
          (el.getAttribute('data-group-ids') || '').split(',').filter(Boolean),
        renderHTML: (attrs: Record<string, any>) =>
          Array.isArray(attrs.groupIds) && attrs.groupIds.length
            ? { 'data-group-ids': attrs.groupIds.join(',') }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="voice-answer"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Lesbare Fassung (ohne Erwartungshorizont) für HTML-/Markdown-Export und Druck.
    const a = node.attrs as VoiceAnswerAttributes;
    const max = voiceMaxPoints(a);
    const children: any[] = [
      [
        'p',
        { class: 'voice-answer-title' },
        ['strong', {}, `🎤 ${a.title || 'Sprachaufnahme'}`],
        max > 0 ? ` (${max.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Punkte)` : '',
      ],
    ];
    if (a.question) children.push(['p', { class: 'voice-answer-question' }, a.question]);
    if (a.promptText) {
      children.push([
        'blockquote',
        a.promptLang ? { lang: a.promptLang } : {},
        ['p', {}, a.promptText],
      ]);
    }
    children.push(['p', { class: 'voice-answer-hint' }, '(Mündliche Antwort als Audioaufnahme)']);
    return [
      'div',
      mergeAttributes(
        { 'data-type': 'voice-answer', class: 'lt4-voice-answer' },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
      ...children,
    ];
  },

  renderText({ node }) {
    return voiceToPlainText(node.attrs as VoiceAnswerAttributes);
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
        return !!target.closest?.(
          'input, textarea, select, button, label, audio, [data-voice-interactive]',
        );
      },
      ignoreMutation: () => true,
    });
  },

  addCommands() {
    return {
      insertVoiceAnswer:
        (attrs = {}) =>
        ({ commands }) => {
          const voiceId = createVoiceId();
          this.storage.autoOpenId = voiceId;
          return commands.insertContent({
            type: this.name,
            attrs: { ...attrs, voiceId },
          });
        },
    };
  },

  addProseMirrorPlugins() {
    const type = this.name;
    return [
      // Jeder Block braucht eine eigene ID (Aufnahmen hängen daran).
      new Plugin({
        key: new PluginKey('lt4VoiceAnswerIds'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          if (transactions.some((tr) => tr.getMeta('y-sync$'))) return null;
          const seen = new Set<string>();
          const fixes: { pos: number; attrs: any }[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name !== type) return;
            const id = node.attrs.voiceId;
            if (!id || seen.has(id)) {
              fixes.push({ pos, attrs: { ...node.attrs, voiceId: createVoiceId() } });
            } else {
              seen.add(id);
            }
          });
          if (!fixes.length) return null;
          const tr = state.tr;
          for (const f of fixes) tr.setNodeMarkup(f.pos, undefined, f.attrs);
          return tr;
        },
      }),
    ];
  },
});
