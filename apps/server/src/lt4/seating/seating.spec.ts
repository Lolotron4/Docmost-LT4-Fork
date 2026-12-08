// LT4-Fork: Tests für Sitzplan & Anwesenheit (Prüfung, Gruppen, Auswertung, HTML ohne Anwesenheit).
import {
  assignSeats,
  attendanceCsv,
  makeRandomGroups,
  moveSeatPerson,
  normalizeSeatingAttrs,
  peopleFromLines,
  pickRandomPerson,
  placePerson,
  summarizeAttendance,
  isAttendanceDate,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';
import { cleanMarkEntries, findSeatings } from './seating.service';

const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

const attrs = normalizeSeatingAttrs({
  seatingId: 's1',
  title: '7b',
  cols: 3,
  rows: 2,
  people: [
    { id: 'a', name: 'Anna', userId: '0190b2c4-6c2e-7a7a-9a1a-1234567890ab' },
    { id: 'b', name: 'Ben' },
    { id: 'c', name: 'Cem' },
    { id: 'a', name: 'Doppelt' },
    { id: 'x', name: '   ' },
  ],
  seats: [
    { x: 0, y: 0, personId: 'a' },
    { x: 1, y: 0, personId: 'a' },
    { x: 2, y: 0, personId: 'zzz' },
    { x: 5, y: 0, personId: 'b' },
    { x: 0, y: 1, personId: 'c' },
    { x: 0, y: 1, personId: 'b' },
  ],
  groups: [{ name: 'G1', personIds: ['a', 'b', 'a', 'nope'] }],
});

describe('Sitzplan: Attribute', () => {
  it('bereinigt Personen, Plätze und Gruppen', () => {
    expect(attrs.people.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(attrs.people[0].userId).toBeDefined();
    expect(attrs.seats).toEqual([
      { x: 0, y: 0, personId: 'a' },
      { x: 1, y: 0, personId: null },
      { x: 2, y: 0, personId: null },
      { x: 0, y: 1, personId: 'c' },
    ]);
    expect(attrs.groups).toEqual([{ name: 'G1', personIds: ['a', 'b'] }]);
  });

  it('übernimmt IDs beim Bearbeiten der Namensliste', () => {
    const next = peopleFromLines('Anna\nNeu\n\nben', attrs.people);
    expect(next[0].id).toBe('a');
    expect(next[2]).toMatchObject({ id: 'b', name: 'ben' });
    expect(next[1].id).not.toMatch(/^[abc]$/);
  });

  it('verteilt, tauscht und setzt Personen', () => {
    const seats = assignSeats(attrs.seats, ['c', 'b']);
    expect(seats.map((s) => s.personId)).toEqual(['c', 'b', null, null]);
    const moved = moveSeatPerson(seats, { x: 0, y: 0 }, { x: 0, y: 1 });
    expect(moved.map((s) => s.personId)).toEqual([null, 'b', null, 'c']);
    const placed = placePerson(moved, 'b', { x: 2, y: 0 });
    expect(placed.map((s) => s.personId)).toEqual([null, null, 'b', 'c']);
  });
});

describe('Sitzplan: Zufall', () => {
  it('bildet Gruppen nach Größe ohne Mini-Gruppe', () => {
    const groups = makeRandomGroups(['1', '2', '3', '4', '5', '6', '7'], 'size', 3, seq([0.5]));
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.personIds.length).sort()).toEqual([3, 4]);
    expect(new Set(groups.flatMap((g) => g.personIds)).size).toBe(7);
  });

  it('bildet genau n Gruppen', () => {
    const groups = makeRandomGroups(['1', '2', '3', '4', '5'], 'count', 3, seq([0.1, 0.9]));
    expect(groups.map((g) => g.personIds.length)).toEqual([2, 2, 1]);
    expect(makeRandomGroups(['1'], 'count', 4)).toHaveLength(1);
    expect(makeRandomGroups([], 'count', 4)).toEqual([]);
  });

  it('zieht ohne Wiederholung', () => {
    expect(pickRandomPerson(['a', 'b'], ['a'], seq([0.99]))).toBe('b');
    expect(pickRandomPerson(['a'], ['a'])).toBeNull();
  });
});

describe('Anwesenheit', () => {
  const records = [
    { date: '2026-12-01', personId: 'a', status: 'present' as const },
    { date: '2026-12-02', personId: 'a', status: 'late' as const },
    { date: '2026-12-03', personId: 'a', status: 'absent' as const },
    { date: '2026-12-01', personId: 'b', status: 'excused' as const, note: 'krank; Attest' },
  ];

  it('wertet pro Person aus', () => {
    const s = summarizeAttendance(attrs.people, records);
    expect(s[0]).toMatchObject({ present: 1, late: 1, absent: 1, marked: 3 });
    expect(s[0].rate).toBeCloseTo(2 / 3);
    expect(summarizeAttendance(attrs.people, records, { lateCountsPresent: false })[0].rate).toBeCloseTo(1 / 3);
    expect(s[2].rate).toBeNull();
    expect(summarizeAttendance(attrs.people, records, { from: '2026-12-02' })[0].marked).toBe(2);
  });

  it('erzeugt CSV mit Tagen', () => {
    const csv = attendanceCsv(attrs.people, records).split('\n');
    expect(csv[0]).toBe('Name;2026-12-01;2026-12-02;2026-12-03;anwesend;fehlt;verspätet;entschuldigt;Quote');
    expect(csv[1]).toBe('Anna;A;V;F;1;1;1;0;67 %');
    expect(csv[2]).toBe('Ben;E;;;0;0;0;1;0 %');
  });

  it('prüft Einträge', () => {
    expect(isAttendanceDate('2026-02-30')).toBe(false);
    expect(isAttendanceDate('2026-12-08')).toBe(true);
    expect(cleanMarkEntries([{ personId: 'a', status: 'absent', note: ' krank ' }, { personId: 'a', status: '' }])).toEqual([
      { personId: 'a', status: null, note: null },
    ]);
    expect(() => cleanMarkEntries([{ personId: 'a', status: 'weg' }])).toThrow();
    expect(() => cleanMarkEntries([{ personId: '', status: 'absent' }])).toThrow();
  });
});

describe('Sitzplan im Dokument', () => {
  it('findet Blöcke und exportiert ohne Anwesenheit', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'seating', attrs: { ...attrs, seatingId: 's1' } }],
    };
    expect(findSeatings(doc).get('s1')?.people).toHaveLength(3);
    const html = jsonToHtml(doc as any);
    expect(html).toContain('data-type="seating"');
    expect(html).toContain('Anna');
    const back = htmlToJson(html) as any;
    expect(back.content[0].type).toBe('seating');
    expect(back.content[0].attrs.people).toHaveLength(3);
    expect(back.content[0].attrs.seatingId).toBe('s1');
  });
});
