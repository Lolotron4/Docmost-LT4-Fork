// LT4-Fork: Tests für den Timer-Block (Zeitlogik + HTML-Rundreise).
import {
  formatTimerMs,
  timerAdd,
  timerFinished,
  timerPause,
  timerRemainingMs,
  timerReset,
  timerStart,
  type TimerState,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

const base: TimerState = {
  mode: 'duration',
  durationSec: 600,
  targetAt: '',
  status: 'idle',
  endsAt: 0,
  remainingMs: 0,
};

describe('LT4 Timer', () => {
  it('formatiert Zeiten', () => {
    expect(formatTimerMs(0)).toBe('00:00');
    expect(formatTimerMs(1)).toBe('00:01');
    expect(formatTimerMs(600_000)).toBe('10:00');
    expect(formatTimerMs(3_723_000)).toBe('1:02:03');
    expect(formatTimerMs(2 * 86_400_000 + 3_600_000)).toBe('2 T 01:00:00');
  });

  it('startet, pausiert, setzt fort und zurück', () => {
    const now = 1_000_000;
    let s: TimerState = { ...base, ...timerStart(base, now) };
    expect(s.status).toBe('running');
    expect(timerRemainingMs(s, now + 60_000)).toBe(540_000);
    s = { ...s, ...timerPause(s, now + 60_000) };
    expect(s.status).toBe('paused');
    expect(timerRemainingMs(s, now + 999_999)).toBe(540_000);
    s = { ...s, ...timerStart(s, now + 100_000) };
    expect(timerRemainingMs(s, now + 100_000)).toBe(540_000);
    expect(timerFinished(s, now + 100_000 + 540_000)).toBe(true);
    s = { ...s, ...timerReset() };
    expect(timerRemainingMs(s, now)).toBe(600_000);
  });

  it('verlängert um eine Minute, auch nach Ablauf', () => {
    const now = 1_000_000;
    const s: TimerState = { ...base, status: 'running', endsAt: now - 5_000 };
    const next = { ...s, ...timerAdd(s, now, 60_000) };
    expect(timerRemainingMs(next, now)).toBe(60_000);
    expect(timerAdd(base, now, 60_000).durationSec).toBe(660);
  });

  it('zählt bis zu einem Termin', () => {
    const target = '2030-01-01T08:00:00.000Z';
    const s: TimerState = { ...base, mode: 'until', targetAt: target };
    const t = Date.parse(target);
    expect(timerRemainingMs(s, t - 90_000)).toBe(90_000);
    expect(timerFinished(s, t + 1)).toBe(true);
  });

  it('übersteht HTML-Rundreise', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'timer',
          attrs: {
            timerId: 't1',
            title: 'Arbeitsphase',
            mode: 'duration',
            durationSec: 900,
            status: 'running',
            endsAt: 123456789,
            remainingMs: 0,
            sound: false,
          },
        },
      ],
    };
    const html = jsonToHtml(doc);
    expect(html).toContain('Arbeitsphase: 15:00');
    const back = htmlToJson(html) as any;
    const a = back.content[0].attrs;
    expect(a).toMatchObject({
      timerId: 't1',
      title: 'Arbeitsphase',
      durationSec: 900,
      status: 'running',
      endsAt: 123456789,
      sound: false,
    });
  });
});
