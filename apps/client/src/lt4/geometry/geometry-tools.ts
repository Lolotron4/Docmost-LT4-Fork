// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Werkzeuge des Geometrie-Blocks: was ein Klick mit welchem Werkzeug
 * erzeugt, welche Objekte es gerade sucht und wie die Vorschau aussieht.
 * Ohne React, damit Web und LT4-Docs-App dieselbe Logik nutzen.
 */
import {
  type ComputedGeometry,
  type GeoObject,
  type GeoShape,
  type GeoType,
  GEO_POINT_COLOR,
  computeGeometry,
  createGeoId,
  imageLabel,
  intersectShapes,
  isPathShape,
  nextGeoLabel,
  projectOnShape,
} from "@docmost/editor-ext";

export type ToolId =
  | "move"
  | "point"
  | "intersect"
  | "midpoint"
  | "segment"
  | "segmentFixed"
  | "line"
  | "ray"
  | "polygon"
  | "regularPolygon"
  | "circle"
  | "circleR"
  | "angle"
  | "measure"
  | "perpendicular"
  | "parallel"
  | "bisector"
  | "angleBisector"
  | "reflectLine"
  | "reflectPoint"
  | "rotate"
  | "translate"
  | "delete";

export type ToolValue = { label: string; min: number; max: number; step: number; def: number; suffix?: string };

export type ToolDef = {
  label: string;
  /** Hinweis je Schritt (Index = Anzahl schon gewählter Objekte) */
  hints: string[];
  value?: ToolValue;
};

export const TOOL_DEFS: Record<ToolId, ToolDef> = {
  move: { label: "Move", hints: ["Drag points to change the construction. Click an object to select it."] },
  point: { label: "Point", hints: ["Click to place a point – on an object it stays on it, at a crossing it becomes the intersection."] },
  intersect: { label: "Intersection", hints: ["Click the first line or circle.", "Click the second line or circle."] },
  midpoint: { label: "Midpoint", hints: ["Click two points or a segment.", "Click the second point."] },
  segment: { label: "Segment", hints: ["Click the start point.", "Click the end point."] },
  segmentFixed: {
    label: "Segment with given length",
    hints: ["Choose the length, then click the start point."],
    value: { label: "Length", min: 0.1, max: 1000, step: 0.5, def: 5 },
  },
  line: { label: "Line", hints: ["Click the first point.", "Click a second point on the line."] },
  ray: { label: "Ray", hints: ["Click the start point.", "Click a point the ray passes through."] },
  polygon: { label: "Polygon", hints: ["Click the corners one after another.", "Click the next corner.", "Click the next corner.", "Click the next corner or the first corner to finish."] },
  regularPolygon: {
    label: "Regular polygon",
    hints: ["Choose the number of corners, then click the first corner.", "Click the second corner."],
    value: { label: "Corners", min: 3, max: 20, step: 1, def: 6 },
  },
  circle: { label: "Circle through point", hints: ["Click the centre.", "Click a point on the circle."] },
  circleR: {
    label: "Circle with radius",
    hints: ["Choose the radius, then click the centre."],
    value: { label: "Radius", min: 0.1, max: 1000, step: 0.5, def: 3 },
  },
  angle: { label: "Angle", hints: ["Click a point on the first arm.", "Click the vertex.", "Click a point on the second arm."] },
  measure: { label: "Show measurement", hints: ["Click a segment, circle, polygon, angle or point to show or hide its measurement."] },
  perpendicular: { label: "Perpendicular line", hints: ["Click a line (or segment) and a point.", "Now click the other one."] },
  parallel: { label: "Parallel line", hints: ["Click a line (or segment) and a point.", "Now click the other one."] },
  bisector: { label: "Perpendicular bisector", hints: ["Click a segment or two points.", "Click the second point."] },
  angleBisector: { label: "Angle bisector", hints: ["Click a point on the first arm.", "Click the vertex.", "Click a point on the second arm."] },
  reflectLine: { label: "Reflect in line", hints: ["Click the object to reflect.", "Click the mirror line."] },
  reflectPoint: { label: "Reflect in point", hints: ["Click the object to reflect.", "Click the centre of reflection."] },
  rotate: {
    label: "Rotate around point",
    hints: ["Choose the angle, then click the object to rotate.", "Click the centre of rotation."],
    value: { label: "Angle", min: -360, max: 360, step: 5, def: 90, suffix: "°" },
  },
  translate: { label: "Translate", hints: ["Click the object to move.", "Click the start of the arrow.", "Click the end of the arrow."] },
  delete: { label: "Delete", hints: ["Click an object to delete it (objects built on it are deleted too)."] },
};

/** Werkzeuggruppen der Leiste (erste = Symbol der Gruppe) */
export const TOOL_GROUPS: ToolId[][] = [
  ["move"],
  ["point", "intersect", "midpoint"],
  ["segment", "segmentFixed", "line", "ray"],
  ["perpendicular", "parallel", "bisector", "angleBisector"],
  ["polygon", "regularPolygon"],
  ["circle", "circleR"],
  ["angle", "measure"],
  ["reflectLine", "reflectPoint", "rotate", "translate"],
  ["delete"],
];

export type ToolContext = {
  objects: GeoObject[];
  computed: ComputedGeometry;
  /** Einrastweite (0 = aus) */
  snap: number;
  color: string;
  value: number;
  /** Diese Objekte darf das Werkzeug ändern/löschen (z. B. eigene Konstruktion) */
  canModify: (id: string) => boolean;
};

export type TapInput = { x: number; y: number; hits: string[]; unitPerPx: number };

export type TapResult = {
  picked: string[];
  add?: GeoObject[];
  remove?: string[];
  patch?: Record<string, Partial<GeoObject>>;
  select?: string | null;
};

const kindOf = (c: ComputedGeometry, id: string) => c.get(id)?.kind;
const isPoint = (c: ComputedGeometry, id: string) => kindOf(c, id) === "point";
const isLine = (c: ComputedGeometry, id: string) => kindOf(c, id) === "line";
const isPath = (c: ComputedGeometry, id: string) => isPathShape(c.get(id));
const isSegment = (c: ComputedGeometry, id: string) => {
  const s = c.get(id);
  return s?.kind === "line" && s.mode === "segment";
};

/** Darf das Werkzeug im aktuellen Schritt dieses Objekt anklicken? */
export function toolAccepts(tool: ToolId, picked: string[], id: string, ctx: ToolContext): boolean {
  const c = ctx.computed;
  const n = picked.length;
  switch (tool) {
    case "move":
      return true;
    case "measure":
      return ctx.canModify(id);
    case "delete":
      return ctx.canModify(id);
    case "point":
    case "segment":
    case "line":
    case "ray":
    case "circle":
    case "circleR":
    case "segmentFixed":
    case "regularPolygon":
    case "angle":
    case "angleBisector":
    case "polygon":
      return isPoint(c, id) || isPath(c, id);
    case "intersect":
      return isPath(c, id) && !picked.includes(id);
    case "midpoint":
      return isPoint(c, id) || (n === 0 && (isSegment(c, id) || kindOf(c, id) === "circle"));
    case "bisector":
      return isPoint(c, id) || (n === 0 && isSegment(c, id));
    case "perpendicular":
    case "parallel": {
      if (n === 0) return true;
      return isLine(c, picked[0]) ? true : isLine(c, id);
    }
    case "reflectLine":
      return n === 0 ? kindOf(c, id) !== undefined : isLine(c, id) && id !== picked[0];
    case "reflectPoint":
    case "rotate":
      return n === 0 ? kindOf(c, id) !== undefined : isPoint(c, id) || isPath(c, id);
    case "translate":
      return n === 0 ? kindOf(c, id) !== undefined : isPoint(c, id) || isPath(c, id);
  }
  return false;
}

function snapTo(v: number, step: number) {
  return step > 0 ? Number((Math.round(v / step) * step).toPrecision(12)) : Number(v.toPrecision(10));
}

/**
 * Punkt für einen Klick: vorhandener Punkt, Schnittpunkt zweier Linien,
 * Punkt auf einer Linie/einem Kreis oder freier (eingerasteter) Punkt.
 */
export function ensurePoint(input: TapInput, ctx: ToolContext, add: GeoObject[]): string {
  const c = ctx.computed;
  const all = [...ctx.objects, ...add];
  const hitPoint = input.hits.find((h) => isPoint(c, h));
  if (hitPoint) return hitPoint;
  const paths = input.hits.filter((h) => isPath(c, h)).slice(0, 5);
  const tol = 12 * input.unitPerPx;
  // Schnittpunkt in der Nähe?
  let best: { a: string; b: string; i: number; d: number } | null = null;
  for (let i = 0; i < paths.length; i++)
    for (let j = i + 1; j < paths.length; j++) {
      const list = intersectShapes(c.get(paths[i])!, c.get(paths[j])!);
      list.forEach(([x, y], k) => {
        const d = Math.hypot(x - input.x, y - input.y);
        if (d < tol && (!best || d < best.d)) best = { a: paths[i], b: paths[j], i: k, d };
      });
    }
  const id = createGeoId();
  if (best) {
    const b = best as { a: string; b: string; i: number };
    add.push({ id, type: "intersection", refs: [b.a, b.b], value: b.i, label: nextGeoLabel("intersection", "point", all), color: GEO_POINT_COLOR });
    return id;
  }
  if (paths.length) {
    const t = projectOnShape(c.get(paths[0])!, input.x, input.y);
    if (t !== null) {
      add.push({ id, type: "pointOn", refs: [paths[0]], value: Number(t.toPrecision(10)), label: nextGeoLabel("pointOn", "point", all), color: GEO_POINT_COLOR });
      return id;
    }
  }
  add.push({
    id,
    type: "point",
    x: snapTo(input.x, ctx.snap),
    y: snapTo(input.y, ctx.snap),
    label: nextGeoLabel("point", "point", all),
    color: GEO_POINT_COLOR,
  });
  return id;
}

function make(type: GeoType, refs: string[], ctx: ToolContext, add: GeoObject[], extra: Partial<GeoObject> = {}): GeoObject {
  const all = [...ctx.objects, ...add];
  const pointLike = type === "midpoint" || type === "intersection";
  const o: GeoObject = {
    id: createGeoId(),
    type,
    refs,
    color: pointLike ? GEO_POINT_COLOR : ctx.color,
    // Vielecke: Name im Bild stört meist, Ecken und Seiten tragen die Namen
    ...(type === "polygon" || type === "regularPolygon" ? { showLabel: false } : {}),
    ...extra,
  };
  if (!o.label) {
    // Abbilder heißen wie das Urbild mit Strich
    const transform = type === "reflectLine" || type === "reflectPoint" || type === "rotate" || type === "translate";
    const src = transform ? all.find((x) => x.id === refs[0]) : undefined;
    const kind = transform ? ctx.computed.get(refs[0])?.kind : undefined;
    o.label = (src && imageLabel(src.label, all)) || nextGeoLabel(type, kind, all);
    if (src && kind === "point") o.color = src.color || GEO_POINT_COLOR;
    if (src && kind !== "point" && src.color) o.color = src.color;
  }
  add.push(o);
  return o;
}

/** Klick mit einem Werkzeug auswerten. */
export function toolTap(tool: ToolId, picked: string[], input: TapInput, ctx: ToolContext): TapResult {
  const c = ctx.computed;
  const add: GeoObject[] = [];
  const accepted = input.hits.filter((h) => toolAccepts(tool, picked, h, ctx));
  const first = accepted[0];
  const point = () => ensurePoint({ ...input, hits: accepted.length ? accepted : input.hits }, ctx, add);

  switch (tool) {
    case "move":
      return { picked: [], select: first ?? null };

    case "measure": {
      if (!first) return { picked: [] };
      const o = ctx.objects.find((x) => x.id === first);
      return { picked: [], patch: { [first]: { measure: !o?.measure } }, select: first };
    }

    case "delete":
      return first ? { picked: [], remove: [first] } : { picked: [] };

    case "point": {
      const before = add.length;
      const id = point();
      return { picked: [], add, select: add.length > before ? null : id };
    }

    case "intersect": {
      if (!first) return { picked };
      if (picked.length === 0) return { picked: [first] };
      const a = picked[0];
      const list = intersectShapes(c.get(a)!, c.get(first)!);
      if (!list.length) return { picked: [] };
      // Alle Schnittpunkte anlegen (bei Kreisen zwei)
      list.forEach((_, i) => make("intersection", [a, first], ctx, add, { value: i }));
      return { picked: [], add };
    }

    case "midpoint":
    case "bisector": {
      if (picked.length === 0 && first && !isPoint(c, first)) {
        make(tool, [first], ctx, add);
        return { picked: [], add };
      }
      const id = point();
      if (picked.length === 0) return { picked: [id], add };
      if (id === picked[0]) return { picked, add };
      make(tool, [picked[0], id], ctx, add);
      return { picked: [], add };
    }

    case "segment":
    case "line":
    case "ray":
    case "circle": {
      const id = point();
      if (picked.length === 0) return { picked: [id], add };
      if (id === picked[0]) return { picked, add };
      make(tool, [picked[0], id], ctx, add);
      return { picked: [], add };
    }

    case "circleR": {
      const id = point();
      make("circleR", [id], ctx, add, { value: Math.max(0, ctx.value) });
      return { picked: [], add };
    }

    case "segmentFixed": {
      // Hilfskreis (unsichtbar) + Endpunkt darauf + Strecke: Länge bleibt beim Ziehen fest
      const id = point();
      const k = make("circleR", [id], ctx, add, { value: Math.max(0.0001, ctx.value), hidden: true });
      const end = make("pointOn", [k.id], ctx, add, { value: 0, color: GEO_POINT_COLOR, label: nextGeoLabel("point", "point", [...ctx.objects, ...add]) });
      make("segment", [id, end.id], ctx, add, { measure: true });
      return { picked: [], add };
    }

    case "regularPolygon": {
      const id = point();
      if (picked.length === 0) return { picked: [id], add };
      if (id === picked[0]) return { picked, add };
      make("regularPolygon", [picked[0], id], ctx, add, { value: Math.round(Math.max(3, Math.min(40, ctx.value))) });
      return { picked: [], add };
    }

    case "polygon": {
      if (picked.length >= 3 && input.hits.includes(picked[0])) {
        make("polygon", picked, ctx, add);
        return { picked: [], add };
      }
      const id = point();
      if (picked.includes(id)) return { picked, add };
      return { picked: [...picked, id], add };
    }

    case "angle":
    case "angleBisector": {
      const id = point();
      if (picked.length < 2) {
        if (picked.includes(id)) return { picked, add };
        return { picked: [...picked, id], add };
      }
      if (id === picked[1]) return { picked, add };
      make(tool, [picked[0], picked[1], id], ctx, add, tool === "angle" ? { measure: true } : {});
      return { picked: [], add };
    }

    case "perpendicular":
    case "parallel": {
      if (picked.length === 0) {
        if (first && isLine(c, first)) return { picked: [first] };
        const id = point();
        return { picked: [id], add };
      }
      const havePoint = isPoint(c, picked[0]) || add.some((a) => a.id === picked[0]);
      if (havePoint) {
        if (!first || !isLine(c, first)) return { picked };
        make(tool, [first, picked[0]], ctx, add);
        return { picked: [], add };
      }
      const id = point();
      make(tool, [picked[0], id], ctx, add);
      return { picked: [], add };
    }

    case "reflectLine": {
      if (picked.length === 0) return first ? { picked: [first] } : { picked };
      if (!first || !isLine(c, first)) return { picked };
      make("reflectLine", [picked[0], first], ctx, add);
      return { picked: [], add };
    }

    case "reflectPoint":
    case "rotate": {
      if (picked.length === 0) return first ? { picked: [first] } : { picked };
      const id = point();
      make(tool, [picked[0], id], ctx, add, tool === "rotate" ? { value: ctx.value } : {});
      return { picked: [], add };
    }

    case "translate": {
      if (picked.length === 0) return first ? { picked: [first] } : { picked };
      const id = point();
      if (picked.length === 1) return { picked: [picked[0], id], add };
      if (id === picked[1]) return { picked, add };
      make("translate", [picked[0], picked[1], id], ctx, add);
      return { picked: [], add };
    }
  }
  return { picked };
}

/** Vorschau der entstehenden Konstruktion bis zum Mauszeiger. */
export function toolPreview(tool: ToolId, picked: string[], mouse: { x: number; y: number } | null, ctx: ToolContext): GeoShape[] {
  if (!mouse) return [];
  const M = "__mouse";
  const m: GeoObject = { id: M, type: "point", x: mouse.x, y: mouse.y };
  const cand = (type: GeoType, refs: string[], value?: number): GeoShape[] => {
    const c = computeGeometry([m, { id: "__cand", type, refs, value }], undefined, ctx.computed);
    const s = c.get("__cand");
    return s ? [s] : [];
  };
  const p0 = picked[0];
  switch (tool) {
    case "segment":
    case "line":
    case "ray":
    case "circle":
    case "bisector":
      return picked.length === 1 ? cand(tool, [p0, M]) : [];
    case "midpoint":
      return picked.length === 1 ? cand("midpoint", [p0, M]) : [];
    case "circleR":
      return cand("circleR", [M], ctx.value);
    case "segmentFixed":
      return [{ kind: "line", mode: "segment", x1: mouse.x, y1: mouse.y, x2: mouse.x + ctx.value, y2: mouse.y }];
    case "regularPolygon":
      return picked.length === 1 ? cand("regularPolygon", [p0, M], ctx.value) : [];
    case "polygon": {
      if (!picked.length) return [];
      const out: GeoShape[] = [];
      const ids = [...picked, M];
      for (let i = 0; i + 1 < ids.length; i++) out.push(...cand("segment", [ids[i], ids[i + 1]]));
      if (picked.length >= 2) out.push(...cand("segment", [M, picked[0]]));
      return out;
    }
    case "angle":
    case "angleBisector":
      if (picked.length === 1) return cand("segment", [p0, M]);
      if (picked.length === 2) return [...cand("segment", [picked[1], M]), ...cand(tool, [p0, picked[1], M])];
      return [];
    case "perpendicular":
    case "parallel":
      return picked.length === 1 && isLine(ctx.computed, p0) ? cand(tool, [p0, M]) : [];
    case "reflectPoint":
      return picked.length === 1 ? cand("reflectPoint", [p0, M]) : [];
    case "rotate":
      return picked.length === 1 ? cand("rotate", [p0, M], ctx.value) : [];
    case "translate":
      return picked.length === 2 ? cand("translate", [p0, picked[1], M]) : [];
  }
  return [];
}
