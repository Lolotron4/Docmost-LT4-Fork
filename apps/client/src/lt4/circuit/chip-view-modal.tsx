/**
 * LT4: Blick in einen eigenen Baustein (Doppelklick, auch im Lesemodus).
 * Zeigt die innere Schaltung schreibgeschützt und live mit den Pegeln der
 * laufenden Simulation. Verschachtelte eigene Bausteine lassen sich per
 * Doppelklick weiter öffnen.
 */
import { useMemo, useState } from "react";
import { Breadcrumbs, Anchor, Modal, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type CircuitChipDef,
  type CircuitElement,
  type CircuitResult,
  type Pt,
  chipDefFor,
  circuitLabels,
  customChipPins,
  elTerminals,
} from "@docmost/editor-ext";
import CircuitCanvas from "./circuit-canvas";

export interface ChipViewEntry {
  /** Präfix in der flachen Schaltung, z. B. "c1/" oder "c1/c3/" */
  prefix: string;
  el: CircuitElement;
  def: CircuitChipDef;
  /** Bausteindefinitionen, die innerhalb gelten */
  defs: Record<string, CircuitChipDef>;
}

/** Öffnet einen eigenen Baustein, liefert null für 74xx und unbekannte */
export function chipViewEntry(
  el: CircuitElement,
  defs: Record<string, CircuitChipDef>,
  parentPrefix = "",
): ChipViewEntry | null {
  const def = chipDefFor(el, defs);
  if (!def?.elements?.length) return null;
  return {
    prefix: `${parentPrefix}${el.id}/`,
    el,
    def,
    defs: { ...defs, ...(def.chips ?? {}) },
  };
}

const MARGIN = 2;

export default function ChipViewModal(props: {
  entry: ChipViewEntry;
  flat: CircuitElement[];
  result: CircuitResult | null;
  phases: Map<string, number>;
  showCurrent: boolean;
  showVoltage: boolean;
  showValues: boolean;
  hideReadings: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [stack, setStack] = useState<ChipViewEntry[]>([props.entry]);
  const [zoom, setZoom] = useState(1);
  const cur = stack[stack.length - 1];
  const { def, prefix } = cur;

  // Innere Elemente an den Rand rücken
  const view = useMemo(() => {
    const els = def.elements ?? [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = 0;
    let maxY = 0;
    for (const e of els) {
      for (const p of [e.a, e.b, ...(e.pts ?? []), ...elTerminals(e)]) {
        minX = Math.min(minX, p[0]);
        minY = Math.min(minY, p[1]);
        maxX = Math.max(maxX, p[0]);
        maxY = Math.max(maxY, p[1]);
      }
    }
    if (!Number.isFinite(minX)) minX = minY = 0;
    const ox = Math.max(0, minX - MARGIN);
    const oy = Math.max(0, minY - MARGIN);
    const mv = (p: Pt): Pt => [p[0] - ox, p[1] - oy];
    const elements = els.map((e) => ({
      ...e,
      a: mv(e.a),
      b: mv(e.b),
      ...(e.pts ? { pts: e.pts.map(mv) } : {}),
      ...(e.pw ? { pw: [mv(e.pw[0]), mv(e.pw[1])] as [Pt, Pt] } : {}),
    }));
    return {
      elements,
      ox,
      oy,
      width: Math.max(12, maxX - ox + MARGIN),
      height: Math.max(8, maxY - oy + MARGIN),
    };
  }, [def]);

  // Verschiebung der inneren Schaltung in der flachen Schaltung finden
  const shift = useMemo((): Pt | null => {
    const pins = customChipPins(def.elements ?? [], def.pinOrder);
    const base = prefix.slice(0, -1);
    for (let k = 0; k < pins.length; k++) {
      const w = props.flat.find((e) => e.id === `${base}/pin${k}`);
      if (w) return [w.a[0] - pins[k].a[0], w.a[1] - pins[k].a[1]];
    }
    for (const e of def.elements ?? []) {
      if (e.type === "chip" || e.type === "pin") continue;
      const f = props.flat.find((x) => x.id === prefix + e.id);
      if (f) return [f.a[0] - e.a[0], f.a[1] - e.a[1]];
    }
    return null;
  }, [def, prefix, props.flat]);

  const result = useMemo((): CircuitResult | null => {
    const r = props.result;
    if (!r) return null;
    const pointV: Record<string, number> = {};
    if (shift) {
      for (const [k, v] of Object.entries(r.pointV)) {
        const [x, y] = k.split(",").map(Number);
        const ix = x - shift[0];
        const iy = y - shift[1];
        if (ix < 0 || iy < 0 || ix >= 100_000 || iy >= 100_000) continue;
        pointV[`${ix - view.ox},${iy - view.oy}`] = v;
      }
    }
    const readings: CircuitResult["readings"] = {};
    for (const [k, v] of Object.entries(r.readings)) {
      if (k.startsWith(prefix)) readings[k.slice(prefix.length)] = v;
    }
    return { ...r, pointV, readings, warnings: [] };
  }, [props.result, shift, prefix, view]);

  const phases = new Map<string, number>();
  props.phases.forEach((v, k) => {
    if (k.startsWith(prefix)) phases.set(k.slice(prefix.length), v);
  });

  const labels = useMemo(() => circuitLabels(view.elements), [view]);
  const noop = () => {};

  return (
    <Modal
      opened
      onClose={props.onClose}
      size="xl"
      title={t("Inside the chip: {{name}}", { name: def.name })}
    >
      {stack.length > 1 && (
        <Breadcrumbs mb="xs" separator="›">
          {stack.map((s, i) => (
            <Anchor
              key={s.prefix}
              size="sm"
              component="button"
              type="button"
              onClick={() => setStack(stack.slice(0, i + 1))}
            >
              {s.def.name}
            </Anchor>
          ))}
        </Breadcrumbs>
      )}
      {def.description && (
        <Text size="sm" c="dimmed" mb="xs">
          {def.description}
        </Text>
      )}
      <div style={{ overflow: "auto", maxHeight: "70vh" }}>
        <CircuitCanvas
          elements={view.elements}
          chips={cur.defs}
          width={view.width}
          height={view.height}
          result={result}
          controls={{}}
          labels={labels}
          phases={phases}
          editable={false}
          tool={{ kind: "select" }}
          onToolDone={noop}
          selectedIds={[]}
          onSelect={noop}
          zoom={zoom}
          onZoom={setZoom}
          onChange={noop}
          onToggle={noop}
          onPress={noop}
          onHover={noop}
          onOpenChip={(el) => {
            const next = chipViewEntry(el, cur.defs, prefix);
            if (next) setStack([...stack, next]);
          }}
          showCurrent={props.showCurrent}
          showVoltage={props.showVoltage}
          showValues={props.showValues}
          hideReadings={props.hideReadings}
          ariaLabel={def.name}
        />
      </div>
      <Text size="xs" c="dimmed" mt="xs">
        {t(
          "Live view, read only. Double-click a chip inside to look into it as well.",
        )}
      </Text>
    </Modal>
  );
}
