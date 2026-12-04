// LT4-Fork: Tests für Freitext-Antworten (Hilfsfunktionen + HTML ohne Musterlösung im Text).
import {
  formatFreetextPoints,
  freetextIsLocked,
  freetextMaxPoints,
  freetextWordCount,
  normalizeFreetextPoints,
} from '@docmost/editor-ext';
import { jsonToHtml, htmlToJson } from '../../collaboration/collaboration.util';

describe('Freitext-Antworten', () => {
  it('zählt Wörter', () => {
    expect(freetextWordCount('')).toBe(0);
    expect(freetextWordCount('  Hallo   Welt! ')).toBe(2);
    expect(freetextWordCount('Die Ost-West-Achse, 2,5 km lang.')).toBe(5);
    expect(freetextWordCount(undefined)).toBe(0);
  });

  it('rundet und begrenzt Punkte', () => {
    expect(normalizeFreetextPoints('7,3', 10)).toBe(7.5);
    expect(normalizeFreetextPoints(12, 10)).toBe(10);
    expect(normalizeFreetextPoints(-1, 10)).toBe(0);
    expect(normalizeFreetextPoints('', 10)).toBeNull();
    expect(normalizeFreetextPoints('abc', 10)).toBeNull();
    expect(freetextMaxPoints({ maxPoints: 5 })).toBe(5);
    expect(freetextMaxPoints({})).toBe(0);
    expect(formatFreetextPoints(7.5)).toBe('7,5');
  });

  it('sperrt nach Abgabe und Bewertung', () => {
    expect(freetextIsLocked('draft')).toBe(false);
    expect(freetextIsLocked('returned')).toBe(false);
    expect(freetextIsLocked('submitted')).toBe(true);
    expect(freetextIsLocked('graded')).toBe(true);
  });

  it('übersteht HTML hin und zurück, Musterlösung nur im Attribut', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'freetext',
          attrs: {
            freetextId: 'ft-1',
            title: 'Erörterung',
            question: 'Warum ist der Himmel blau?',
            maxPoints: 10,
            minWords: 50,
            maxWords: 0,
            sampleSolution: 'Rayleigh-Streuung',
            solutionMode: 'never',
            saveMode: 'group',
            groupIds: ['g1', 'g2'],
          },
        },
      ],
    };
    const html = jsonToHtml(doc);
    expect(html).toContain('data-type="freetext"');
    expect(html).toContain('Warum ist der Himmel blau?');
    expect(html).toContain('(10 Punkte)');
    // sichtbarer Text ohne Musterlösung
    expect(html.replace(/data-[a-z-]+="[^"]*"/g, '')).not.toContain('Rayleigh');
    const node = (htmlToJson(html) as any).content[0];
    expect(node.type).toBe('freetext');
    expect(node.attrs).toMatchObject({
      freetextId: 'ft-1',
      maxPoints: 10,
      minWords: 50,
      sampleSolution: 'Rayleigh-Streuung',
      solutionMode: 'never',
      saveMode: 'group',
      groupIds: ['g1', 'g2'],
    });
  });
});
