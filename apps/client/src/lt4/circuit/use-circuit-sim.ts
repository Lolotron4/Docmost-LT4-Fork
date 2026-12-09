// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Simulation im Browser: rechnet je Bildschirmbild mehrere Zeitschritte,
 * bewegt die Strompunkte und pausiert, solange der Block nicht sichtbar ist.
 * Nur relative Importe (auch von der LT4-Docs-App genutzt).
 */
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  type CircuitControls,
  type CircuitElement,
  type CircuitResult,
  type CircuitState,
  createCircuitState,
  elValue,
  isGateType,
  simulateCircuit,
} from "@docmost/editor-ext";

const MAX_STEPS = 200;

/** Geschwindigkeit der Strompunkte in px/s (logarithmisch, damit kleine Ströme sichtbar bleiben) */
function dotSpeed(i: number): number {
  const a = Math.abs(i);
  if (a < 1e-7) return 0;
  return Math.sign(i) * Math.min(160, 45 * Math.log10(1 + a / 1e-4));
}

function cloneState(s: CircuitState): CircuitState {
  return {
    t: s.t,
    vCap: { ...s.vCap },
    iInd: { ...s.iInd },
    vDiode: { ...s.vDiode },
    fuseHeat: { ...s.fuseHeat },
    broken: { ...s.broken },
    rms: { ...s.rms },
    logic: { ...s.logic },
  };
}

export function useCircuitSim(opts: {
  elements: CircuitElement[];
  controls: CircuitControls;
  speed: number;
  running: boolean;
  containerRef: RefObject<HTMLElement | null>;
}) {
  const { elements, controls, speed, running, containerRef } = opts;
  const stateRef = useRef<CircuitState>(createCircuitState());
  const phases = useRef(new Map<string, number>());
  const [result, setResult] = useState<CircuitResult | null>(null);
  const [time, setTime] = useState(0);
  const [visible, setVisible] = useState(true);
  const [resetTick, setResetTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setVisible(entries.some((e) => e.isIntersecting)),
      { rootMargin: "100px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [containerRef]);

  useEffect(() => {
    const hasAC = elements.some((e) => e.type === "acsource");
    const dynamic = elements.some(
      (e) =>
        e.type === "capacitor" ||
        e.type === "inductor" ||
        e.type === "acsource",
    );
    const logic = elements.some(
      (e) => isGateType(e.type) || e.type === "clock",
    );
    let dtTarget = dynamic ? 2e-4 : logic ? 1e-3 : 0.02;
    if (hasAC) {
      const fMax = Math.max(
        ...elements
          .filter((e) => e.type === "acsource")
          .map((e) => elValue(e, "f")),
      );
      dtTarget = Math.min(dtTarget, 1 / (40 * Math.max(fMax, 1e-3)));
    }
    const clocks = elements.filter((e) => e.type === "clock");
    if (clocks.length) {
      const fMax = Math.max(...clocks.map((e) => elValue(e, "f")));
      dtTarget = Math.min(dtTarget, 1 / (20 * fMax));
    }

    // Stand ohne Zeitfortschritt (pausiert oder unsichtbar)
    const snapshot = () => {
      const s = cloneState(stateRef.current);
      const res = simulateCircuit(elements, s, { dt: 1e-9, controls });
      // Logikgatter dürfen sich auch im Stillstand einschwingen
      if (logic) {
        for (let k = 0; k < 20; k++)
          simulateCircuit(elements, s, { dt: 1e-9, controls });
        stateRef.current.logic = s.logic;
        setResult(simulateCircuit(elements, s, { dt: 1e-9, controls }));
      } else setResult(res);
    };

    if (!running || !visible) {
      snapshot();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const simT = real * Math.max(1e-6, speed);
      const n = Math.max(1, Math.min(MAX_STEPS, Math.ceil(simT / dtTarget)));
      const dt = simT / n || 1e-6;
      let res: CircuitResult | null = null;
      for (let k = 0; k < n; k++)
        res = simulateCircuit(elements, stateRef.current, { dt, controls });
      if (res) {
        if (res.ok) {
          for (const [id, r] of Object.entries(res.readings)) {
            const v = dotSpeed(r.i);
            if (!v) continue;
            phases.current.set(id, (phases.current.get(id) ?? 0) + v * real);
          }
        }
        setResult(res);
        setTime(stateRef.current.t);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [elements, controls, speed, running, visible, resetTick]);

  const reset = () => {
    stateRef.current = createCircuitState();
    phases.current.clear();
    setTime(0);
    setResetTick((n) => n + 1);
  };

  return { result, time, phases: phases.current, reset };
}
