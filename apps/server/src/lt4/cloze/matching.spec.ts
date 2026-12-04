// LT4-Fork: Tests für Zuordnungs- und Reihenfolge-Aufgaben (Auswertung + HTML ohne Lösungen).
import {
  decodeMatchingAnswer,
  encodeMatchingAnswer,
  matchingStartOrder,
  matchingTask,
  scoreMatching,
} from '@docmost/editor-ext';
import { jsonToHtml, htmlToJson } from '../../collaboration/collaboration.util';

const pairs = matchingTask({
  kind: 'pairs',
  targets: [
    { id: 'tde', text: 'Deutschland' },
    { id: 'tfr', text: 'Frankreich' },
    { id: 'tleer', text: '' },
  ],
  items: [
    { id: 'ber', text: 'Berlin', targetId: 'tde' },
    { id: 'par', text: 'Paris', targetId: 'tfr' },
    { id: 'mun', text: 'München', targetId: 'tde' }, // zweite Karte für ein Paar -> Ablenker
    { id: 'rom', text: 'Rom', targetId: null },
  ],
});

const groups = matchingTask({
  kind: 'categories',
  targets: [
    { id: 'saeu', text: 'Säugetiere' },
    { id: 'voeg', text: 'Vögel' },
  ],
  items: [
    { id: 'hund', text: 'Hund', targetId: 'saeu' },
    { id: 'wal', text: 'Wal', targetId: 'saeu' },
    { id: 'amsel', text: 'Amsel', targetId: 'voeg' },
    { id: 'hai', text: 'Hai', targetId: null },
  ],
});

const order = matchingTask({
  kind: 'order',
  items: [
    { id: 'a', text: 'Steinzeit' },
    { id: 'b', text: 'Antike' },
    { id: 'c', text: 'Mittelalter' },
    { id: 'd', text: 'Neuzeit' },
  ],
});

describe('Zuordnungsaufgaben', () => {
  it('bereinigt Paare (leere Ziele weg, doppelte Karten werden Ablenker)', () => {
    expect(pairs.targets.map((t) => t.id)).toEqual(['tde', 'tfr']);
    expect(pairs.items.find((i) => i.id === 'mun')?.targetId).toBeNull();
  });

  it('wertet Paare aus, Ablenker ziehen Punkte ab', () => {
    const enc = encodeMatchingAnswer(pairs, { placed: { ber: 'tde', par: 'tfr' }, order: [] });
    expect(scoreMatching(pairs, enc)).toMatchObject({ correct: 2, total: 2, filled: 2 });
    const wrong = scoreMatching(pairs, ['rom=tde', 'par=tfr']);
    expect(wrong).toMatchObject({ correct: 0, total: 2, filled: 1, wrongDistractors: 1 });
  });

  it('lässt pro Paar nur eine Karte zu', () => {
    const a = decodeMatchingAnswer(pairs, ['ber=tde', 'mun=tde', 'kaputt', 'xx=tde']);
    expect(Object.keys(a.placed)).toEqual(['ber']);
  });

  it('wertet Gruppen aus', () => {
    const s = scoreMatching(groups, ['hund=saeu', 'wal=voeg', 'amsel=voeg']);
    expect(s).toMatchObject({ correct: 2, total: 3, filled: 3, results: [true, false, true] });
    expect(scoreMatching(groups, ['hund=saeu', 'wal=saeu', 'amsel=voeg', 'hai=saeu']).correct).toBe(2);
  });

  it('wertet Reihenfolgen pro Platz aus', () => {
    const right = encodeMatchingAnswer(order, { placed: {}, order: ['a', 'b', 'c', 'd'] });
    expect(right).toEqual(['a=0', 'b=1', 'c=2', 'd=3']);
    expect(scoreMatching(order, right)).toMatchObject({ correct: 4, total: 4 });
    expect(scoreMatching(order, ['b=0', 'a=1', 'c=2', 'd=3'])).toMatchObject({
      correct: 2,
      results: [false, false, true, true],
    });
    // nichts bewegt = nichts beantwortet
    expect(scoreMatching(order, [])).toMatchObject({ correct: 0, filled: 0 });
    // neue Karte wird hinten angehängt
    expect(decodeMatchingAnswer(order, ['b=0', 'a=1']).order).toEqual(['b', 'a', 'c', 'd']);
  });

  it('mischt stabil und nie schon richtig', () => {
    const s1 = matchingStartOrder(order, 'x').map((i) => i.id);
    expect(s1).toEqual(matchingStartOrder(order, 'x').map((i) => i.id));
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      expect(matchingStartOrder(order, seed).map((i) => i.id)).not.toEqual(['a', 'b', 'c', 'd']);
    }
  });

  it('übersteht HTML hin und zurück, ohne Lösungen im Text', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'matching',
          attrs: {
            matchingId: 'm-1',
            kind: 'pairs',
            title: 'Hauptstädte',
            targets: pairs.targets,
            items: pairs.items,
            saveMode: 'group',
            groupIds: ['g1'],
          },
        },
      ],
    };
    const html = jsonToHtml(doc);
    expect(html).toContain('data-type="matching"');
    expect(html).toContain('Deutschland  →  ________');
    const back = htmlToJson(html) as any;
    const node = back.content[0];
    expect(node.type).toBe('matching');
    expect(node.attrs.matchingId).toBe('m-1');
    expect(node.attrs.kind).toBe('pairs');
    expect(node.attrs.saveMode).toBe('group');
    expect(node.attrs.groupIds).toEqual(['g1']);
    expect(node.attrs.items.find((i: any) => i.id === 'ber').targetId).toBe('tde');
  });
});
