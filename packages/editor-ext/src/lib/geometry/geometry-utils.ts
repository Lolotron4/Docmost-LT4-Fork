// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenkern des Geometrie-Blocks ("geometry"): dynamische Konstruktionen aus
 * Punkten, Strecken, Geraden, Kreisen, Vielecken, Winkeln und Abbildungen.
 * Jedes Objekt verweist nur auf frühere Objekte (refs). Wird ein freier Punkt
 * verschoben, rechnet `computeGeometry` alle abhängigen Objekte neu.
 * Reine Funktionen ohne DOM – auch im Server (Text/Word-Export, Tests).
 */
import { formatPlotNumber } from '../plot/plot-math';

export type GeoType =
  | 'point'
  | 'pointOn'
  | 'midpoint'
  | 'intersection'
  | 'segment'
  | 'line'
  | 'ray'
  | 'circle'
  | 'circleR'
  | 'polygon'
  | 'regularPolygon'
  | 'angle'
  | 'perpendicular'
  | 'parallel'
  | 'bisector'
  | 'angleBisector'
  | 'reflectLine'
  | 'reflectPoint'
  | 'rotate'
  | 'translate';

export type GeoObject = {
  id: string;
  type: GeoType;
  /** Name, z. B. "A", "a", "k", "α" */
  label?: string;
  color?: string;
  hidden?: boolean;
  /** Name im Bild anzeigen (Standard: an) */
  showLabel?: boolean;
  /** Maß anzeigen: Länge, Radius, Fläche, Winkelgröße oder Koordinaten */
  measure?: boolean;
  dashed?: boolean;
  /** Freier Punkt darf nicht verschoben werden */
  fixed?: boolean;
  /** Freier Punkt */
  x?: number;
  y?: number;
  /** Abhängigkeiten (ids früherer Objekte), Bedeutung je nach Typ */
  refs?: string[];
  /**
   * Zahl je nach Typ: Radius (circleR), Lage auf dem Objekt (pointOn),
   * Nummer des Schnittpunkts (intersection), Eckenzahl (regularPolygon),
   * Drehwinkel in Grad (rotate), 1 = überstumpfe Winkel erlauben (angle).
   */
  value?: number;
};

export type GeoView = { xMin: number; xMax: number; yMin: number; yMax: number };

export type GeoSettings = {
  height: number;
  grid: boolean;
  axes: boolean;
  /** Neue Punkte am Gitter einrasten */
  snap: boolean;
  /** Nachkommastellen der Maße */
  decimals: number;
  /** Einheit der Längen, z. B. "cm" */
  unit: string;
  /** Lesende dürfen freie Punkte verschieben (nur bei sich) */
  readersDrag: boolean;
  /** Lesende dürfen selbst weiterkonstruieren (bleibt im Browser/Gerät) */
  readersConstruct: boolean;
  /** Konstruktion Schritt für Schritt abspielen */
  steps: boolean;
  /** Objektliste für Lesende anzeigen */
  showList: boolean;
  /** Lesende dürfen verschieben und zoomen */
  explore: boolean;
};

export const DEFAULT_GEO_VIEW: GeoView = { xMin: -2, xMax: 12, yMin: -2, yMax: 8 };

export const DEFAULT_GEO_SETTINGS: GeoSettings = {
  height: 420,
  grid: true,
  axes: false,
  snap: true,
  decimals: 1,
  unit: '',
  readersDrag: true,
  readersConstruct: false,
  steps: false,
  showList: false,
  explore: true,
};

export const GEO_COLORS = ['#1c7ed6', '#e03131', '#2f9e44', '#f08c00', '#7048e8', '#0c8599', '#d6336c', '#495057'];
export const GEO_POINT_COLOR = '#343a40';

export function createGeoId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// --- Berechnete Formen -----------------------------------------------------

export type GeoPointShape = { kind: 'point'; x: number; y: number };
export type GeoLineShape = {
  kind: 'line';
  mode: 'segment' | 'line' | 'ray';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};
export type GeoCircleShape = { kind: 'circle'; cx: number; cy: number; r: number };
export type GeoPolygonShape = { kind: 'polygon'; pts: Array<[number, number]> };
export type GeoAngleShape = {
  kind: 'angle';
  ax: number;
  ay: number;
  sx: number;
  sy: number;
  bx: number;
  by: number;
  /** Startrichtung (Bogenmaß) und Öffnung gegen den Uhrzeigersinn */
  start: number;
  sweep: number;
  deg: number;
  reflex: boolean;
};
export type GeoShape = GeoPointShape | GeoLineShape | GeoCircleShape | GeoPolygonShape | GeoAngleShape;

export type ComputedGeometry = Map<string, GeoShape>;

const EPS = 1e-9;

export function isPointType(t: GeoType) {
  return t === 'point' || t === 'pointOn' || t === 'midpoint' || t === 'intersection';
}

export function isLineShape(s: GeoShape | undefined): s is GeoLineShape {
  return !!s && s.kind === 'line';
}

/** Objekt (oder Abbild) liefert eine Linie/Kreis/Vieleck – schneidbar. */
export function isPathShape(s: GeoShape | undefined) {
  return !!s && (s.kind === 'line' || s.kind === 'circle' || s.kind === 'polygon');
}

function angleShape(ax: number, ay: number, sx: number, sy: number, bx: number, by: number, reflexAllowed: boolean): GeoAngleShape | undefined {
  const a1 = Math.atan2(ay - sy, ax - sx);
  const a2 = Math.atan2(by - sy, bx - sx);
  if ((ax === sx && ay === sy) || (bx === sx && by === sy)) return undefined;
  let sweep = a2 - a1;
  while (sweep < 0) sweep += Math.PI * 2;
  while (sweep >= Math.PI * 2) sweep -= Math.PI * 2;
  let start = a1;
  if (!reflexAllowed && sweep > Math.PI + 1e-12) {
    start = a2;
    sweep = Math.PI * 2 - sweep;
  }
  return { kind: 'angle', ax, ay, sx, sy, bx, by, start, sweep, deg: (sweep * 180) / Math.PI, reflex: reflexAllowed };
}

/** Bildet eine Form punktweise ab (Spiegelung, Drehung, Verschiebung). */
function mapShape(s: GeoShape, f: (x: number, y: number) => [number, number]): GeoShape {
  switch (s.kind) {
    case 'point': {
      const [x, y] = f(s.x, s.y);
      return { kind: 'point', x, y };
    }
    case 'line': {
      const [x1, y1] = f(s.x1, s.y1);
      const [x2, y2] = f(s.x2, s.y2);
      return { ...s, x1, y1, x2, y2 };
    }
    case 'circle': {
      const [cx, cy] = f(s.cx, s.cy);
      return { ...s, cx, cy };
    }
    case 'polygon':
      return { kind: 'polygon', pts: s.pts.map(([x, y]) => f(x, y)) };
    case 'angle': {
      const [ax, ay] = f(s.ax, s.ay);
      const [sx, sy] = f(s.sx, s.sy);
      const [bx, by] = f(s.bx, s.by);
      // Spiegelung kehrt den Umlaufsinn um: Schenkel tauschen, Größe bleibt
      const a = angleShape(ax, ay, sx, sy, bx, by, s.reflex);
      const b = angleShape(bx, by, sx, sy, ax, ay, s.reflex);
      if (!a) return s;
      return b && Math.abs(b.deg - s.deg) < Math.abs(a.deg - s.deg) ? b : a;
    }
  }
}

function reflectAcross(l: GeoLineShape) {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const len2 = dx * dx + dy * dy;
  return (x: number, y: number): [number, number] => {
    const t = ((x - l.x1) * dx + (y - l.y1) * dy) / len2;
    const px = l.x1 + t * dx;
    const py = l.y1 + t * dy;
    return [2 * px - x, 2 * py - y];
  };
}

function rotateAround(cx: number, cy: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (x: number, y: number): [number, number] => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

/** Teilstrecken einer Form, auf denen Punkte liegen/geschnitten werden. */
export function pathSegments(s: GeoShape): GeoLineShape[] {
  if (s.kind === 'line') return [s];
  if (s.kind === 'polygon') {
    return s.pts.map(([x1, y1], i) => {
      const [x2, y2] = s.pts[(i + 1) % s.pts.length];
      return { kind: 'line', mode: 'segment', x1, y1, x2, y2 };
    });
  }
  return [];
}

function lineParamOk(l: GeoLineShape, t: number) {
  if (l.mode === 'segment') return t >= -1e-9 && t <= 1 + 1e-9;
  if (l.mode === 'ray') return t >= -1e-9;
  return true;
}

function intersectLines(a: GeoLineShape, b: GeoLineShape): Array<[number, number]> {
  const dax = a.x2 - a.x1;
  const day = a.y2 - a.y1;
  const dbx = b.x2 - b.x1;
  const dby = b.y2 - b.y1;
  const den = dax * dby - day * dbx;
  if (Math.abs(den) < EPS) return [];
  const t = ((b.x1 - a.x1) * dby - (b.y1 - a.y1) * dbx) / den;
  const u = ((b.x1 - a.x1) * day - (b.y1 - a.y1) * dax) / den;
  if (!lineParamOk(a, t) || !lineParamOk(b, u)) return [];
  return [[a.x1 + t * dax, a.y1 + t * day]];
}

function intersectLineCircle(l: GeoLineShape, c: GeoCircleShape): Array<[number, number]> {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  const fx = l.x1 - c.cx;
  const fy = l.y1 - c.cy;
  const A = dx * dx + dy * dy;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - c.r * c.r;
  const disc = B * B - 4 * A * C;
  if (A < EPS || disc < -1e-9) return [];
  const sq = Math.sqrt(Math.max(0, disc));
  const ts = disc <= 1e-12 ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
  return ts.filter((t) => lineParamOk(l, t)).map((t) => [l.x1 + t * dx, l.y1 + t * dy] as [number, number]);
}

function intersectCircles(a: GeoCircleShape, b: GeoCircleShape): Array<[number, number]> {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const d = Math.hypot(dx, dy);
  if (d < EPS || d > a.r + b.r + 1e-9 || d < Math.abs(a.r - b.r) - 1e-9) return [];
  const l = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a.r * a.r - l * l));
  const mx = a.cx + (l * dx) / d;
  const my = a.cy + (l * dy) / d;
  if (h < 1e-9) return [[mx, my]];
  // Reihenfolge fest: zuerst links von der Mittelpunktsverbindung a -> b
  return [
    [mx - (h * dy) / d, my + (h * dx) / d],
    [mx + (h * dy) / d, my - (h * dx) / d],
  ];
}

/** Alle Schnittpunkte zweier Formen in fester Reihenfolge. */
export function intersectShapes(a: GeoShape, b: GeoShape): Array<[number, number]> {
  if (a.kind === 'circle' && b.kind === 'circle') return intersectCircles(a, b);
  if (a.kind === 'circle') return intersectShapes(b, a);
  const segsA = pathSegments(a);
  if (!segsA.length) return [];
  const out: Array<[number, number]> = [];
  for (const sa of segsA) {
    if (b.kind === 'circle') out.push(...intersectLineCircle(sa, b));
    else for (const sb of pathSegments(b)) out.push(...intersectLines(sa, sb));
  }
  // Doppelte (an Ecken von Vielecken) entfernen
  const uniq: Array<[number, number]> = [];
  for (const p of out) if (!uniq.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-7)) uniq.push(p);
  return uniq;
}

/** Punkt auf einer Form zum Parameter t (Linie: entlang P1->P2, Kreis: Winkel, Vieleck: Umfangsanteil). */
export function pointOnShape(s: GeoShape, t: number): [number, number] | null {
  if (s.kind === 'line') {
    let tt = t;
    if (s.mode === 'segment') tt = Math.max(0, Math.min(1, tt));
    if (s.mode === 'ray') tt = Math.max(0, tt);
    return [s.x1 + tt * (s.x2 - s.x1), s.y1 + tt * (s.y2 - s.y1)];
  }
  if (s.kind === 'circle') return [s.cx + s.r * Math.cos(t), s.cy + s.r * Math.sin(t)];
  if (s.kind === 'polygon') {
    const segs = pathSegments(s);
    const lens = segs.map((g) => Math.hypot(g.x2 - g.x1, g.y2 - g.y1));
    const total = lens.reduce((a, b) => a + b, 0);
    if (total < EPS) return null;
    let rest = (((t % 1) + 1) % 1) * total;
    for (let i = 0; i < segs.length; i++) {
      if (rest <= lens[i] || i === segs.length - 1) {
        const k = lens[i] > EPS ? rest / lens[i] : 0;
        return [segs[i].x1 + k * (segs[i].x2 - segs[i].x1), segs[i].y1 + k * (segs[i].y2 - segs[i].y1)];
      }
      rest -= lens[i];
    }
  }
  return null;
}

/** Parameter t des nächsten Punkts einer Form zu (x, y) – Gegenstück zu pointOnShape. */
export function projectOnShape(s: GeoShape, x: number, y: number): number | null {
  if (s.kind === 'line') {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < EPS) return null;
    let t = ((x - s.x1) * dx + (y - s.y1) * dy) / len2;
    if (s.mode === 'segment') t = Math.max(0, Math.min(1, t));
    if (s.mode === 'ray') t = Math.max(0, t);
    return t;
  }
  if (s.kind === 'circle') return Math.atan2(y - s.cy, x - s.cx);
  if (s.kind === 'polygon') {
    const segs = pathSegments(s);
    const lens = segs.map((g) => Math.hypot(g.x2 - g.x1, g.y2 - g.y1));
    const total = lens.reduce((a, b) => a + b, 0);
    if (total < EPS) return null;
    let best = Infinity;
    let bestT = 0;
    let acc = 0;
    segs.forEach((g, i) => {
      const k = projectOnShape(g, x, y) ?? 0;
      const px = g.x1 + k * (g.x2 - g.x1);
      const py = g.y1 + k * (g.y2 - g.y1);
      const d = Math.hypot(px - x, py - y);
      if (d < best) {
        best = d;
        bestT = (acc + k * lens[i]) / total;
      }
      acc += lens[i];
    });
    return bestT;
  }
  return null;
}

function pt(c: ComputedGeometry, id: string | undefined): GeoPointShape | undefined {
  const s = id ? c.get(id) : undefined;
  return s && s.kind === 'point' ? s : undefined;
}

function computeOne(o: GeoObject, c: ComputedGeometry): GeoShape | undefined {
  const r = o.refs || [];
  switch (o.type) {
    case 'point':
      return Number.isFinite(o.x) && Number.isFinite(o.y) ? { kind: 'point', x: o.x!, y: o.y! } : undefined;
    case 'pointOn': {
      const s = c.get(r[0]);
      const p = s ? pointOnShape(s, o.value ?? 0) : null;
      return p ? { kind: 'point', x: p[0], y: p[1] } : undefined;
    }
    case 'midpoint': {
      if (r.length === 1) {
        const s = c.get(r[0]);
        if (s?.kind === 'line') return { kind: 'point', x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 };
        if (s?.kind === 'circle') return { kind: 'point', x: s.cx, y: s.cy };
        return undefined;
      }
      const a = pt(c, r[0]);
      const b = pt(c, r[1]);
      return a && b ? { kind: 'point', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : undefined;
    }
    case 'intersection': {
      const a = c.get(r[0]);
      const b = c.get(r[1]);
      if (!a || !b) return undefined;
      const list = intersectShapes(a, b);
      const p = list[o.value ?? 0];
      return p ? { kind: 'point', x: p[0], y: p[1] } : undefined;
    }
    case 'segment':
    case 'line':
    case 'ray': {
      const a = pt(c, r[0]);
      const b = pt(c, r[1]);
      if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < EPS) return a && b && o.type === 'segment' ? { kind: 'line', mode: 'segment', x1: a.x, y1: a.y, x2: b.x, y2: b.y } : undefined;
      return { kind: 'line', mode: o.type, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    case 'circle': {
      const m = pt(c, r[0]);
      const p = pt(c, r[1]);
      return m && p ? { kind: 'circle', cx: m.x, cy: m.y, r: Math.hypot(p.x - m.x, p.y - m.y) } : undefined;
    }
    case 'circleR': {
      const m = pt(c, r[0]);
      const rad = Number(o.value);
      return m && Number.isFinite(rad) && rad >= 0 ? { kind: 'circle', cx: m.x, cy: m.y, r: rad } : undefined;
    }
    case 'polygon': {
      const pts = r.map((id) => pt(c, id));
      if (pts.length < 3 || pts.some((p) => !p)) return undefined;
      return { kind: 'polygon', pts: pts.map((p) => [p!.x, p!.y] as [number, number]) };
    }
    case 'regularPolygon': {
      const a = pt(c, r[0]);
      const b = pt(c, r[1]);
      const n = Math.round(Number(o.value) || 0);
      if (!a || !b || n < 3 || n > 40) return undefined;
      const pts: Array<[number, number]> = [
        [a.x, a.y],
        [b.x, b.y],
      ];
      // Ecken gegen den Uhrzeigersinn: Kante jeweils um den Außenwinkel drehen
      const ext = (2 * Math.PI) / n;
      let vx = b.x - a.x;
      let vy = b.y - a.y;
      for (let i = 2; i < n; i++) {
        const nx = vx * Math.cos(ext) - vy * Math.sin(ext);
        const ny = vx * Math.sin(ext) + vy * Math.cos(ext);
        vx = nx;
        vy = ny;
        const [qx, qy] = pts[i - 1];
        pts.push([qx + vx, qy + vy]);
      }
      return { kind: 'polygon', pts };
    }
    case 'angle': {
      const a = pt(c, r[0]);
      const s = pt(c, r[1]);
      const b = pt(c, r[2]);
      return a && s && b ? angleShape(a.x, a.y, s.x, s.y, b.x, b.y, o.value === 1) : undefined;
    }
    case 'perpendicular':
    case 'parallel': {
      const l = c.get(r[0]);
      const p = pt(c, r[1]);
      if (!isLineShape(l) || !p) return undefined;
      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const [ux, uy] = o.type === 'parallel' ? [dx, dy] : [-dy, dx];
      return { kind: 'line', mode: 'line', x1: p.x, y1: p.y, x2: p.x + ux, y2: p.y + uy };
    }
    case 'bisector': {
      let a: { x: number; y: number } | undefined;
      let b: { x: number; y: number } | undefined;
      if (r.length === 1) {
        const l = c.get(r[0]);
        if (isLineShape(l)) {
          a = { x: l.x1, y: l.y1 };
          b = { x: l.x2, y: l.y2 };
        }
      } else {
        a = pt(c, r[0]);
        b = pt(c, r[1]);
      }
      if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) < EPS) return undefined;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      return { kind: 'line', mode: 'line', x1: mx, y1: my, x2: mx - (b.y - a.y), y2: my + (b.x - a.x) };
    }
    case 'angleBisector': {
      const a = pt(c, r[0]);
      const s = pt(c, r[1]);
      const b = pt(c, r[2]);
      const ang = a && s && b ? angleShape(a.x, a.y, s.x, s.y, b.x, b.y, false) : undefined;
      if (!ang) return undefined;
      const mid = ang.start + ang.sweep / 2;
      return { kind: 'line', mode: 'ray', x1: ang.sx, y1: ang.sy, x2: ang.sx + Math.cos(mid), y2: ang.sy + Math.sin(mid) };
    }
    case 'reflectLine': {
      const src = c.get(r[0]);
      const l = c.get(r[1]);
      if (!src || !isLineShape(l) || Math.hypot(l.x2 - l.x1, l.y2 - l.y1) < EPS) return undefined;
      return mapShape(src, reflectAcross(l));
    }
    case 'reflectPoint': {
      const src = c.get(r[0]);
      const z = pt(c, r[1]);
      if (!src || !z) return undefined;
      return mapShape(src, (x, y) => [2 * z.x - x, 2 * z.y - y]);
    }
    case 'rotate': {
      const src = c.get(r[0]);
      const z = pt(c, r[1]);
      if (!src || !z || !Number.isFinite(Number(o.value))) return undefined;
      return mapShape(src, rotateAround(z.x, z.y, Number(o.value)));
    }
    case 'translate': {
      const src = c.get(r[0]);
      const a = pt(c, r[1]);
      const b = pt(c, r[2]);
      if (!src || !a || !b) return undefined;
      return mapShape(src, (x, y) => [x + b.x - a.x, y + b.y - a.y]);
    }
  }
  return undefined;
}

/**
 * Berechnet alle Objekte in Listenreihenfolge. `overrides` ersetzt die Lage
 * freier Punkte (x/y) bzw. den Parameter von Punkten auf Objekten (t) – fürs
 * Ziehen, ohne zu speichern. Fehlende/ungültige Objekte fehlen im Ergebnis.
 */
export function computeGeometry(
  objects: GeoObject[],
  overrides?: Record<string, { x?: number; y?: number; t?: number }>,
  /** Bereits berechnete Objekte (z. B. für eine Vorschau nur die neuen rechnen) */
  base?: ComputedGeometry,
): ComputedGeometry {
  const c: ComputedGeometry = new Map(base ?? []);
  for (const raw of objects) {
    if (!raw || !raw.id) continue;
    const ov = overrides?.[raw.id];
    const o = ov ? { ...raw, x: ov.x ?? raw.x, y: ov.y ?? raw.y, value: ov.t ?? raw.value } : raw;
    let s: GeoShape | undefined;
    try {
      s = computeOne(o, c);
    } catch {
      s = undefined;
    }
    if (s && shapeFinite(s)) c.set(o.id, s);
  }
  return c;
}

function shapeFinite(s: GeoShape) {
  switch (s.kind) {
    case 'point':
      return Number.isFinite(s.x) && Number.isFinite(s.y);
    case 'line':
      return [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite);
    case 'circle':
      return [s.cx, s.cy, s.r].every(Number.isFinite);
    case 'polygon':
      return s.pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    case 'angle':
      return Number.isFinite(s.deg);
  }
}

// --- Maße ------------------------------------------------------------------

export function polygonArea(pts: Array<[number, number]>): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function polygonPerimeter(pts: Array<[number, number]>): number {
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    u += Math.hypot(x2 - x1, y2 - y1);
  }
  return u;
}

/** Maß als Text, z. B. "3,2 cm", "45°", "A = 6 cm²", "(1 | 2)". Leer, wenn es keins gibt. */
export function geoMeasureText(o: GeoObject, s: GeoShape | undefined, settings: Pick<GeoSettings, 'decimals' | 'unit'>): string {
  if (!s) return '';
  const d = clampDecimals(settings.decimals);
  const unit = settings.unit?.trim() ? ` ${settings.unit.trim()}` : '';
  const area = settings.unit?.trim() ? ` ${settings.unit.trim()}²` : '';
  switch (s.kind) {
    case 'point':
      return `(${formatPlotNumber(s.x, d)} | ${formatPlotNumber(s.y, d)})`;
    case 'line':
      return s.mode === 'segment' ? `${formatPlotNumber(Math.hypot(s.x2 - s.x1, s.y2 - s.y1), d)}${unit}` : '';
    case 'circle':
      return `r = ${formatPlotNumber(s.r, d)}${unit}`;
    case 'polygon':
      return `A = ${formatPlotNumber(polygonArea(s.pts), d)}${area}`;
    case 'angle':
      return `${formatPlotNumber(s.deg, d)}°`;
  }
}

function clampDecimals(d: number) {
  return Math.max(0, Math.min(4, Math.round(Number.isFinite(d) ? d : 1)));
}

// --- Namen -----------------------------------------------------------------

const GREEK = ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω'];
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const SEG = 'abcdefghijlmnopqrstuvwxyz'.split('');
const LINES = 'ghfjlmnpqrstuvw'.split('');

/** Nächster freier Name für ein neues Objekt (Schulschreibweise). */
export function nextGeoLabel(type: GeoType, shape: GeoShape['kind'] | undefined, objects: GeoObject[]): string {
  const used = new Set(objects.map((o) => o.label).filter(Boolean) as string[]);
  const pick = (base: string[], suffixFrom = 1) => {
    for (let n = 0; n < 50; n++) {
      for (const b of base) {
        const name = n === 0 ? b : `${b}${n + suffixFrom - 1}`;
        if (!used.has(name)) return name;
      }
    }
    return `o${objects.length + 1}`;
  };
  const kind = shape ?? (isPointType(type) ? 'point' : undefined);
  if (kind === 'point') return pick(UPPER);
  if (type === 'angle' || kind === 'angle') return pick(GREEK);
  if (type === 'circle' || type === 'circleR' || kind === 'circle') return pick(['k'], 1);
  if (type === 'polygon' || type === 'regularPolygon' || kind === 'polygon') {
    for (let n = 1; n < 200; n++) if (!used.has(`V${n}`)) return `V${n}`;
  }
  if (type === 'segment') return pick(SEG);
  return pick(LINES);
}

/** Abbild-Name: Strich anhängen (A -> A', a -> a'). */
export function imageLabel(src: string | undefined, objects: GeoObject[]): string | undefined {
  if (!src) return undefined;
  const used = new Set(objects.map((o) => o.label));
  let name = `${src}'`;
  while (used.has(name) && name.length < src.length + 4) name += "'";
  return used.has(name) ? undefined : name;
}

/** Ids aller Objekte, die (auch indirekt) von `ids` abhängen – inklusive `ids`. */
export function geoDependents(objects: GeoObject[], ids: string[]): Set<string> {
  const out = new Set(ids);
  for (const o of objects) {
    if (out.has(o.id)) continue;
    if ((o.refs || []).some((r) => out.has(r))) out.add(o.id);
  }
  return out;
}

/** Freie Punkte, von denen ein Objekt direkt abhängt (fürs Verschieben ganzer Figuren). */
export function freeBasePoints(o: GeoObject, objects: GeoObject[]): GeoObject[] | null {
  const byId = new Map(objects.map((x) => [x.id, x]));
  const refs = o.refs || [];
  if (!refs.length) return null;
  const base = refs.map((r) => byId.get(r));
  if (base.some((b) => !b || b.type !== 'point' || b.fixed)) return null;
  return base as GeoObject[];
}

// --- Beschreibung / Normalisieren ------------------------------------------

/** Deutsche Typbezeichnung (Text-Export); die Oberfläche übersetzt über i18n. */
export const GEO_TYPE_NAMES: Record<GeoType, string> = {
  point: 'Punkt',
  pointOn: 'Punkt auf Objekt',
  midpoint: 'Mittelpunkt',
  intersection: 'Schnittpunkt',
  segment: 'Strecke',
  line: 'Gerade',
  ray: 'Halbgerade',
  circle: 'Kreis',
  circleR: 'Kreis mit Radius',
  polygon: 'Vieleck',
  regularPolygon: 'Regelmäßiges Vieleck',
  angle: 'Winkel',
  perpendicular: 'Senkrechte',
  parallel: 'Parallele',
  bisector: 'Mittelsenkrechte',
  angleBisector: 'Winkelhalbierende',
  reflectLine: 'Achsenspiegelung',
  reflectPoint: 'Punktspiegelung',
  rotate: 'Drehung',
  translate: 'Verschiebung',
};

export function normalizeGeoObjects(raw: unknown): GeoObject[] {
  const list = parseJson<unknown[]>(raw, []);
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: GeoObject[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const o = item as GeoObject;
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || !(o.type in GEO_TYPE_NAMES)) continue;
    // Verweise nur auf frühere Objekte (keine Kreise im Abhängigkeitsgraphen)
    if ((o.refs || []).some((r) => !seen.has(r))) continue;
    seen.add(o.id);
    out.push(o);
  }
  return out;
}

export function normalizeGeoSettings(raw: unknown): GeoSettings {
  const s = parseJson<Partial<GeoSettings>>(raw, {});
  const out = { ...DEFAULT_GEO_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
  out.height = Math.max(200, Math.min(1200, Number(out.height) || DEFAULT_GEO_SETTINGS.height));
  out.decimals = clampDecimals(out.decimals);
  out.unit = String(out.unit ?? '').slice(0, 10);
  return out;
}

export function normalizeGeoView(raw: unknown): GeoView {
  const v = parseJson<Partial<GeoView>>(raw, {});
  const out = { ...DEFAULT_GEO_VIEW, ...(v && typeof v === 'object' ? v : {}) } as GeoView;
  const ok = [out.xMin, out.xMax, out.yMin, out.yMax].every((n) => Number.isFinite(n)) && out.xMax > out.xMin && out.yMax > out.yMin;
  return ok ? out : { ...DEFAULT_GEO_VIEW };
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/** Kurzbeschreibung eines Objekts, z. B. "Strecke a = [A, B]". */
export function geoDefinition(o: GeoObject, objects: GeoObject[]): string {
  const byId = new Map(objects.map((x) => [x.id, x]));
  const name = (id: string) => byId.get(id)?.label || '?';
  const refs = (o.refs || []).map(name);
  switch (o.type) {
    case 'point':
      return '';
    case 'circleR':
      return `${refs[0] ?? '?'}, r = ${formatPlotNumber(Number(o.value) || 0, 3)}`;
    case 'regularPolygon':
      return `${refs.join(', ')}, ${Math.round(Number(o.value) || 0)} Ecken`;
    case 'rotate':
      return `${refs[0] ?? '?'} um ${refs[1] ?? '?'}, ${formatPlotNumber(Number(o.value) || 0, 2)}°`;
    case 'translate':
      return `${refs[0] ?? '?'} um ${refs[1] ?? '?'}${refs[2] ?? '?'}`;
    case 'reflectLine':
    case 'reflectPoint':
      return `${refs[0] ?? '?'} an ${refs[1] ?? '?'}`;
    case 'pointOn':
      return `auf ${refs[0] ?? '?'}`;
    case 'intersection':
      return `${refs.join(' ∩ ')}${(o.value ?? 0) > 0 ? ` (${(o.value ?? 0) + 1}.)` : ''}`;
    default:
      return refs.join(', ');
  }
}

/** Text für Suche, Word-Export und Zwischenablage. */
export function geometryToPlainText(attrs: { title?: string; objects?: unknown; settings?: unknown }): string {
  const objects = normalizeGeoObjects(attrs.objects);
  const settings = normalizeGeoSettings(attrs.settings);
  const c = computeGeometry(objects);
  const parts = objects
    .filter((o) => !o.hidden)
    .map((o) => {
      const s = c.get(o.id);
      const label = o.label || '';
      if (o.type === 'point') return `${label}${s ? geoMeasureText(o, s, settings) : ''}`;
      const m = o.measure ? geoMeasureText(o, s, settings) : '';
      const def = geoDefinition(o, objects);
      return `${GEO_TYPE_NAMES[o.type]} ${label}${def ? ` [${def}]` : ''}${m ? ` = ${m.replace(/^[rA] = /, '')}` : ''}`.trim();
    })
    .filter(Boolean);
  const head = attrs.title?.trim() ? `${attrs.title.trim()}: ` : 'Geometrie: ';
  return `📐 ${head}${parts.join('; ') || '–'}`;
}

// --- Vorlagen ----------------------------------------------------------------

export type GeoPreset = 'triangle' | 'thales' | 'reflection';

/** Fertige Konstruktionen für das "/"-Menü (Web und App). */
export function geometryPreset(kind: GeoPreset): { title: string; objects: GeoObject[]; view: GeoView; settings: GeoSettings } {
  const id = createGeoId;
  const P = (label: string, x: number, y: number, extra: Partial<GeoObject> = {}): GeoObject => ({ id: id(), type: 'point', label, x, y, color: GEO_POINT_COLOR, ...extra });
  const settings = { ...DEFAULT_GEO_SETTINGS };
  if (kind === 'triangle') {
    const A = P('A', 1, 1);
    const B = P('B', 8, 1);
    const C = P('C', 3, 5);
    const poly: GeoObject = { id: id(), type: 'polygon', label: 'V1', refs: [A.id, B.id, C.id], color: GEO_COLORS[0], showLabel: false };
    const seg = (label: string, p: GeoObject, q: GeoObject): GeoObject => ({ id: id(), type: 'segment', label, refs: [p.id, q.id], color: GEO_COLORS[0], measure: true });
    const ang = (label: string, p: GeoObject, s: GeoObject, q: GeoObject, color: string): GeoObject => ({ id: id(), type: 'angle', label, refs: [p.id, s.id, q.id], color, measure: true });
    return {
      title: 'Dreieck mit Seiten und Winkeln',
      objects: [
        A, B, C, poly,
        seg('a', B, C), seg('b', C, A), seg('c', A, B),
        ang('α', B, A, C, GEO_COLORS[2]), ang('β', C, B, A, GEO_COLORS[3]), ang('γ', A, C, B, GEO_COLORS[4]),
      ],
      view: { xMin: -1, xMax: 10, yMin: -1, yMax: 7 },
      settings: { ...settings, unit: 'cm' },
    };
  }
  if (kind === 'thales') {
    const A = P('A', 1, 2);
    const B = P('B', 9, 2);
    const AB: GeoObject = { id: id(), type: 'segment', label: 'c', refs: [A.id, B.id], color: GEO_COLORS[7] };
    const M: GeoObject = { id: id(), type: 'midpoint', label: 'M', refs: [A.id, B.id], color: GEO_POINT_COLOR };
    const k: GeoObject = { id: id(), type: 'circle', label: 'k', refs: [M.id, B.id], color: GEO_COLORS[0], dashed: true };
    const C: GeoObject = { id: id(), type: 'pointOn', label: 'C', refs: [k.id], value: 1.15, color: GEO_COLORS[1] };
    const AC: GeoObject = { id: id(), type: 'segment', label: 'b', refs: [A.id, C.id], color: GEO_COLORS[7] };
    const BC: GeoObject = { id: id(), type: 'segment', label: 'a', refs: [B.id, C.id], color: GEO_COLORS[7] };
    const g: GeoObject = { id: id(), type: 'angle', label: 'γ', refs: [A.id, C.id, B.id], color: GEO_COLORS[1], measure: true };
    return {
      title: 'Satz des Thales: Ziehe den Punkt C',
      objects: [A, B, AB, M, k, C, AC, BC, g],
      view: { xMin: -1, xMax: 11, yMin: -3.5, yMax: 7.5 },
      settings,
    };
  }
  const S1 = P('P', 5, -1, { showLabel: false, color: GEO_COLORS[7] });
  const S2 = P('Q', 5, 7, { showLabel: false, color: GEO_COLORS[7] });
  const g: GeoObject = { id: id(), type: 'line', label: 'g', refs: [S1.id, S2.id], color: GEO_COLORS[7] };
  const A = P('A', 1, 1);
  const B = P('B', 4, 2);
  const C = P('C', 2, 5);
  const poly: GeoObject = { id: id(), type: 'polygon', label: 'V1', refs: [A.id, B.id, C.id], color: GEO_COLORS[0], showLabel: false };
  const img = (src: GeoObject, label: string, color: string): GeoObject => ({ id: id(), type: 'reflectLine', label, refs: [src.id, g.id], color });
  return {
    title: 'Achsenspiegelung an der Geraden g',
    objects: [S1, S2, g, A, B, C, poly, img(A, "A'", GEO_POINT_COLOR), img(B, "B'", GEO_POINT_COLOR), img(C, "C'", GEO_POINT_COLOR), { ...img(poly, "V1'", GEO_COLORS[1]), showLabel: false }],
    view: { xMin: -1, xMax: 11, yMin: -1, yMax: 7 },
    settings,
  };
}
