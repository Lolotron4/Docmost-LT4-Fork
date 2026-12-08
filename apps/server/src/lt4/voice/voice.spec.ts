// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  formatVoiceDuration,
  normalizeVoiceLang,
  normalizeVoiceMime,
  normalizeVoicePoints,
  voiceAttemptsLeft,
  voiceMaxAttempts,
  voiceMaxSeconds,
  voiceToPlainText,
} from '@docmost/editor-ext';
import { VoiceService } from './voice.service';

describe('Sprachaufnahme – Hilfsfunktionen', () => {
  it('erkennt Audioformate der Browser', () => {
    expect(normalizeVoiceMime('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(normalizeVoiceMime('audio/mp4')).toBe('audio/mp4');
    expect(normalizeVoiceMime('video/webm')).toBeNull();
    expect(normalizeVoiceMime('text/html')).toBeNull();
    expect(normalizeVoiceMime(undefined)).toBeNull();
  });

  it('begrenzt Länge, Versuche und Punkte', () => {
    expect(voiceMaxSeconds({})).toBe(120);
    expect(voiceMaxSeconds({ maxSeconds: 1 })).toBe(5);
    expect(voiceMaxSeconds({ maxSeconds: 9999 })).toBe(600);
    expect(voiceMaxAttempts({ maxAttempts: -3 })).toBe(0);
    expect(voiceMaxAttempts({ maxAttempts: 3 })).toBe(3);
    expect(normalizeVoicePoints('7,3', 10)).toBe(7.5);
    expect(normalizeVoicePoints(12, 10)).toBe(10);
    expect(voiceAttemptsLeft(0, 5)).toBeNull();
    expect(voiceAttemptsLeft(3, 1)).toBe(2);
    expect(voiceAttemptsLeft(3, 7)).toBe(0);
  });

  it('formatiert Dauer, Sprache und Text', () => {
    expect(formatVoiceDuration(65_000)).toBe('1:05');
    expect(normalizeVoiceLang('en-GB')).toBe('en-GB');
    expect(normalizeVoiceLang('<script>')).toBe('');
    const txt = voiceToPlainText({ title: 'Speaking', promptText: 'Hello', maxPoints: 4 });
    expect(txt).toContain('Speaking');
    expect(txt).toContain('Hello');
    expect(txt).toContain('4 Punkte');
  });

  it('findet den Block im Seiteninhalt', () => {
    const svc = new VoiceService(null as any, null as any, null as any, null as any, null as any, null as any);
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph' },
        { type: 'columns', content: [{ type: 'voiceAnswer', attrs: { voiceId: 'v1', maxPoints: 5 } }] },
      ],
    };
    expect(svc.findBlock(doc, 'v1')?.maxPoints).toBe(5);
    expect(svc.findBlock(doc, 'v2')).toBeNull();
  });
});
