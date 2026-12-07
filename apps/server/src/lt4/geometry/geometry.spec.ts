// LT4-Fork: Tests für den Geometrie-Block (Rechenkern, Vorlagen, HTML-Rundreise).
import {
  computeGeometry,
  geometryPreset,
  geometryToPlainText,
  geoDependents,
  geoMeasureText,
  intersectShapes,
  nextGeoLabel,
  normalizeGeoObjects,
  polygonArea,
  type GeoObject,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

const P = (id: string, x: number, y: number): GeoObject => ({ id, type: 'point', label: id, x, y });
const settings = { decimals: 2, unit: '' };

describe('LT4 Geometrie-Block: Rechenkern', () => {
  it('berechnet Strecken, Mittelpunkte und Kreise', () => {
    const objs: GeoObject[] = [
      P('A', 0, 0),
      P('B', 4, 0),
      { id: 's', type: 'segment', refs: ['A', 'B'] },
      { id: 'M', type: 'midpoint', refs: ['A', 'B'] },
      { id: 'k', type: 'circle', refs: ['M', 'B'] },
      { id: 'k2', type: 'circleR', refs: ['A'], value: 3 },
    ];
    const c = computeGeometry(objs);
    expect(c.get('M')).toEqual({ kind: 'point', x: 2, y: 0 });
    expect(geoMeasureText(objs[2], c.get('s'), settings)).toBe('4');
    expect(c.get('k')).toMatchObject({ kind: 'circle', cx: 2, cy: 0, r: 2 });
    expect(geoMeasureText(objs[5], c.get('k2'), { decimals: 1, unit: 'cm' })).toBe('r = 3 cm');
  });

  it('schneidet Geraden und Kreise', () => {
    const objs: GeoObject[] = [
      P('A', 0, 0),
      P('B', 4, 0),
      P('C', 2, -2),
      P('D', 2, 2),
      { id: 'g', type: 'line', refs: ['A', 'B'] },
      { id: 'h', type: 'segment', refs: ['C', 'D'] },
      { id: 'S', type: 'intersection', refs: ['g', 'h'], value: 0 },
      { id: 'k', type: 'circleR', refs: ['A'], value: 2 },
      { id: 'T1', type: 'intersection', refs: ['g', 'k'], value: 0 },
      { id: 'T2', type: 'intersection', refs: ['g', 'k'], value: 1 },
    ];
    const c = computeGeometry(objs);
    expect(c.get('S')).toMatchObject({ x: 2, y: 0 });
    const xs = [c.get('T1'), c.get('T2')].map((s: any) => Math.round(s.x));
    expect(xs.sort()).toEqual([-2, 2]);
    // Strecke endet vor dem Kreis: kein Schnitt
    expect(intersectShapes({ kind: 'line', mode: 'segment', x1: 5, y1: 5, x2: 6, y2: 6 }, { kind: 'circle', cx: 0, cy: 0, r: 1 })).toEqual([]);
  });

  it('Senkrechte, Parallele, Mittelsenkrechte und Winkel', () => {
    const objs: GeoObject[] = [
      P('A', 0, 0),
      P('B', 4, 0),
      P('C', 0, 3),
      { id: 'g', type: 'line', refs: ['A', 'B'] },
      { id: 'p', type: 'perpendicular', refs: ['g', 'C'] },
      { id: 'q', type: 'parallel', refs: ['g', 'C'] },
      { id: 'm', type: 'bisector', refs: ['A', 'B'] },
      { id: 'w', type: 'angle', refs: ['B', 'A', 'C'] },
      { id: 'w2', type: 'angle', refs: ['C', 'A', 'B'] },
      { id: 'V', type: 'polygon', refs: ['A', 'B', 'C'] },
    ];
    const c = computeGeometry(objs);
    const p: any = c.get('p');
    expect(Math.abs(p.x2 - p.x1)).toBeLessThan(1e-9);
    const q: any = c.get('q');
    expect(Math.abs(q.y2 - q.y1)).toBeLessThan(1e-9);
    const m: any = c.get('m');
    expect(m.x1).toBe(2);
    expect((c.get('w') as any).deg).toBeCloseTo(90);
    // ohne überstumpfe Winkel: Innenwinkel auch in der anderen Reihenfolge
    expect((c.get('w2') as any).deg).toBeCloseTo(90);
    expect(polygonArea((c.get('V') as any).pts)).toBe(6);
  });

  it('Spiegelung, Drehung und regelmäßige Vielecke', () => {
    const objs: GeoObject[] = [
      P('A', 1, 1),
      P('P', 0, -1),
      P('Q', 0, 1),
      { id: 'g', type: 'line', refs: ['P', 'Q'] },
      { id: "A'", type: 'reflectLine', refs: ['A', 'g'] },
      { id: 'Z', type: 'point', x: 0, y: 0 },
      { id: 'A2', type: 'rotate', refs: ['A', 'Z'], value: 90 },
      { id: 'A3', type: 'reflectPoint', refs: ['A', 'Z'] },
      { id: 'B', type: 'point', x: 2, y: 0 },
      { id: 'six', type: 'regularPolygon', refs: ['Z', 'B'], value: 6 },
    ];
    const c = computeGeometry(objs);
    expect(c.get("A'")).toMatchObject({ x: -1, y: 1 });
    const r: any = c.get('A2');
    expect(r.x).toBeCloseTo(-1);
    expect(r.y).toBeCloseTo(1);
    expect(c.get('A3')).toMatchObject({ x: -1, y: -1 });
    const six: any = c.get('six');
    expect(six.pts).toHaveLength(6);
    expect(polygonArea(six.pts)).toBeCloseTo((3 * Math.sqrt(3) / 2) * 4);
  });

  it('Thales: Winkel bleibt 90°, egal wo C liegt', () => {
    const preset = geometryPreset('thales');
    const C = preset.objects.find((o) => o.label === 'C')!;
    const g = preset.objects.find((o) => o.type === 'angle')!;
    for (const t of [0.3, 1, 2.5]) {
      const c = computeGeometry(preset.objects, { [C.id]: { t } });
      expect((c.get(g.id) as any).deg).toBeCloseTo(90);
    }
  });

  it('Vorlagen: Dreieck hat Winkelsumme 180°', () => {
    const preset = geometryPreset('triangle');
    const c = computeGeometry(preset.objects);
    const sum = preset.objects.filter((o) => o.type === 'angle').reduce((a, o) => a + (c.get(o.id) as any).deg, 0);
    expect(sum).toBeCloseTo(180);
    const refl = geometryPreset('reflection');
    expect(computeGeometry(refl.objects).size).toBe(refl.objects.length);
  });

  it('Namen, Abhängige und Normalisieren', () => {
    const objs: GeoObject[] = [P('A', 0, 0), P('B', 1, 0), { id: 's', type: 'segment', refs: ['A', 'B'], label: 'a' }];
    expect(nextGeoLabel('point', 'point', objs)).toBe('C');
    expect(nextGeoLabel('segment', undefined, objs)).toBe('b');
    expect(nextGeoLabel('angle', undefined, objs)).toBe('α');
    expect([...geoDependents(objs, ['B'])].sort()).toEqual(['B', 's']);
    // Verweis auf späteres Objekt wird verworfen
    expect(normalizeGeoObjects([{ id: 'x', type: 'segment', refs: ['y'] }, P('y', 0, 0)])).toHaveLength(1);
    expect(normalizeGeoObjects('kaputt')).toEqual([]);
  });
});

describe('LT4 Geometrie-Block: Text und HTML', () => {
  it('Text-Export nennt Objekte und Maße', () => {
    const preset = geometryPreset('triangle');
    const text = geometryToPlainText(preset);
    expect(text).toContain('Dreieck mit Seiten und Winkeln');
    expect(text).toContain('Strecke a');
    expect(text).toContain('cm');
  });

  it('übersteht die HTML-Rundreise', () => {
    const preset = geometryPreset('thales');
    const doc = {
      type: 'doc',
      content: [{ type: 'geometry', attrs: { geoId: 'g1', ...preset } }],
    };
    const html = jsonToHtml(doc as any);
    expect(html).toContain('data-type="geometry"');
    const back: any = htmlToJson(html);
    const node = back.content[0];
    expect(node.type).toBe('geometry');
    expect(node.attrs.geoId).toBe('g1');
    expect(node.attrs.objects).toHaveLength(preset.objects.length);
    expect(node.attrs.settings.readersDrag).toBe(true);
  });
});
