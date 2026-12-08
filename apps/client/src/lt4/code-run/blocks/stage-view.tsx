// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bühne für Blockprogramme: spielt die gesammelten Befehle der Figur ab
 * (bewegen, drehen, zeichnen, sagen, warten, Kostüme, Bühnenbilder, Klang). 480 × 360 Punkte, Mitte = 0/0,
 * y nach oben – wie bei bekannten Blocksprachen üblich.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import { useEffect, useRef, useState } from "react";
import { ActionIcon, Tooltip } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import classes from "../code-run.module.css";

export type StageOp = [string, ...any[]];

const W = 480;
const H = 360;

type Sprite = {
  x: number;
  y: number;
  dir: number;
  pen: boolean;
  color: string;
  width: number;
  say: string;
  bubble: "say" | "think";
  costume: string;
  size: number;
  visible: boolean;
};

function sx(x: number) {
  return W / 2 + x;
}
function sy(y: number) {
  return H / 2 - y;
}

/** Kostüme drehen sich mit der Richtung (Pfeil, Rakete, Käfer) oder spiegeln sich nur (Katze, Fisch). */
const ROTATE = new Set(["arrow", "rocket", "bug"]);
const FLIP = new Set(["cat", "fish"]);

function shape(ctx: CanvasRenderingContext2D, fill: string, stroke: string, lw = 2) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.fill();
  ctx.stroke();
}
function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** Eigene, einfache Vektor-Kostüme (Blickrichtung nach rechts, Größe ~32 Punkte). */
function drawCostume(ctx: CanvasRenderingContext2D, name: string) {
  switch (name) {
    case "cat": {
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.quadraticCurveTo(-26, -2, -24, -14);
      ctx.strokeStyle = "#c56a00";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-4, 8, 14, 9, 0, 0, Math.PI * 2);
      shape(ctx, "#ff9f1c", "#c56a00");
      ctx.beginPath();
      ctx.moveTo(4, -10);
      ctx.lineTo(6, -24);
      ctx.lineTo(13, -14);
      ctx.lineTo(19, -24);
      ctx.lineTo(22, -10);
      ctx.closePath();
      shape(ctx, "#ff9f1c", "#c56a00");
      circle(ctx, 13, -6, 11);
      shape(ctx, "#ff9f1c", "#c56a00");
      ctx.fillStyle = "#212529";
      circle(ctx, 10, -8, 1.8);
      ctx.fill();
      circle(ctx, 18, -8, 1.8);
      ctx.fill();
      ctx.fillStyle = "#e64980";
      circle(ctx, 14, -3, 1.6);
      ctx.fill();
      break;
    }
    case "fish": {
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-24, -10);
      ctx.lineTo(-24, 10);
      ctx.closePath();
      shape(ctx, "#ff922b", "#d9480f");
      ctx.beginPath();
      ctx.ellipse(2, 0, 16, 10, 0, 0, Math.PI * 2);
      shape(ctx, "#ffa94d", "#d9480f");
      ctx.fillStyle = "#fff";
      circle(ctx, 10, -3, 3.2);
      ctx.fill();
      ctx.fillStyle = "#212529";
      circle(ctx, 11, -3, 1.6);
      ctx.fill();
      break;
    }
    case "rocket": {
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(-24, -5);
      ctx.lineTo(-20, 0);
      ctx.lineTo(-24, 5);
      ctx.closePath();
      shape(ctx, "#ffd43b", "#f76707", 1.5);
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(-16, -15);
      ctx.lineTo(-14, -6);
      ctx.moveTo(-8, 7);
      ctx.lineTo(-16, 15);
      ctx.lineTo(-14, 6);
      shape(ctx, "#e03131", "#a51111");
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.quadraticCurveTo(10, -10, -14, -7);
      ctx.lineTo(-14, 7);
      ctx.quadraticCurveTo(10, 10, 22, 0);
      shape(ctx, "#f1f3f5", "#495057");
      circle(ctx, 6, 0, 4);
      shape(ctx, "#74c0fc", "#1c7ed6", 1.5);
      break;
    }
    case "ball": {
      circle(ctx, 0, 0, 14);
      shape(ctx, "#fa5252", "#c92a2a");
      ctx.fillStyle = "rgba(255,255,255,.7)";
      circle(ctx, -5, -5, 4);
      ctx.fill();
      break;
    }
    case "star": {
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 7 : 17;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      shape(ctx, "#ffd43b", "#f08c00");
      break;
    }
    case "bug": {
      circle(ctx, 12, 0, 6);
      shape(ctx, "#212529", "#212529");
      circle(ctx, -2, 0, 13);
      shape(ctx, "#e03131", "#212529");
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-15, 0);
      ctx.strokeStyle = "#212529";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#212529";
      for (const [x, y] of [[2, -6], [2, 6], [-7, -5], [-7, 5]]) {
        circle(ctx, x, y, 2.4);
        ctx.fill();
      }
      break;
    }
    case "heart": {
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.bezierCurveTo(-24, -2, -12, -20, 0, -8);
      ctx.bezierCurveTo(12, -20, 24, -2, 0, 14);
      shape(ctx, "#f03e3e", "#a51111");
      break;
    }
    case "robot": {
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -21);
      ctx.strokeStyle = "#495057";
      ctx.lineWidth = 2;
      ctx.stroke();
      circle(ctx, 0, -22, 3);
      shape(ctx, "#fa5252", "#c92a2a", 1);
      ctx.beginPath();
      (ctx as any).roundRect ? (ctx as any).roundRect(-14, -14, 28, 24, 5) : ctx.rect(-14, -14, 28, 24);
      shape(ctx, "#ced4da", "#495057");
      ctx.fillStyle = "#1c7ed6";
      circle(ctx, -6, -5, 3.5);
      ctx.fill();
      circle(ctx, 6, -5, 3.5);
      ctx.fill();
      ctx.fillStyle = "#495057";
      ctx.fillRect(-7, 3, 14, 2.5);
      ctx.beginPath();
      ctx.rect(-10, 11, 20, 8);
      shape(ctx, "#adb5bd", "#495057");
      break;
    }
    default: {
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-10, -11);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 11);
      ctx.closePath();
      shape(ctx, "#4c97ff", "#1c4f99");
    }
  }
}

function drawFigure(ctx: CanvasRenderingContext2D, s: Sprite) {
  if (!s.visible) return;
  ctx.save();
  ctx.translate(sx(s.x), sy(s.y));
  const k = s.size / 100;
  ctx.scale(k, k);
  if (ROTATE.has(s.costume)) ctx.rotate(((s.dir - 90) * Math.PI) / 180);
  else if (FLIP.has(s.costume) && s.dir > 180 && s.dir < 360) ctx.scale(-1, 1);
  drawCostume(ctx, s.costume);
  ctx.restore();
}

function drawBubble(ctx: CanvasRenderingContext2D, s: Sprite) {
  if (!s.say || !s.visible) return;
  const text = s.say.length > 80 ? `${s.say.slice(0, 77)}…` : s.say;
  ctx.font = "14px sans-serif";
  const w = Math.min(220, ctx.measureText(text).width + 16);
  const lift = 24 * (s.size / 100);
  const bx = Math.max(4, Math.min(W - w - 4, sx(s.x) + 14));
  const by = Math.max(4, sy(s.y) - lift - 30);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#adb5bd";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  (ctx as any).roundRect ? (ctx as any).roundRect(bx, by, w, 28, 14) : ctx.rect(bx, by, w, 28);
  ctx.fill();
  ctx.stroke();
  if (s.bubble === "think") {
    for (const [dx, dy, r] of [[6, 34, 4], [0, 42, 2.5]]) {
      circle(ctx, bx + 10 + dx, by + dy, r);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(bx + 10, by + 27);
    ctx.lineTo(bx + 6, by + 38);
    ctx.lineTo(bx + 20, by + 27);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(bx + 9, by + 25, 12, 3);
  }
  ctx.fillStyle = "#212529";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + 8, by + 14, w - 16);
}

/** Bühnenbilder (eigene Zeichnungen) */
function drawBackdrop(ctx: CanvasRenderingContext2D, name: string) {
  ctx.clearRect(0, 0, W, H);
  const grad = (stops: string[], y0 = 0, y1 = H) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
  };
  switch (name) {
    case "grid": {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = 1;
      for (let v = -240; v <= 240; v += 20) {
        ctx.strokeStyle = v === 0 ? "#868e96" : v % 100 === 0 ? "#ced4da" : "#eef0f2";
        ctx.beginPath();
        ctx.moveTo(sx(v) + 0.5, 0);
        ctx.lineTo(sx(v) + 0.5, H);
        ctx.stroke();
      }
      for (let v = -180; v <= 180; v += 20) {
        ctx.strokeStyle = v === 0 ? "#868e96" : v % 100 === 0 ? "#ced4da" : "#eef0f2";
        ctx.beginPath();
        ctx.moveTo(0, sy(v) + 0.5);
        ctx.lineTo(W, sy(v) + 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = "#868e96";
      ctx.font = "10px sans-serif";
      ctx.fillText("x", W - 10, sy(0) - 4);
      ctx.fillText("y", sx(0) + 4, 10);
      break;
    }
    case "sky": {
      ctx.fillStyle = grad(["#4dabf7", "#d0ebff"]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffe066";
      circle(ctx, 410, 60, 28);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (const [x, y] of [[90, 80], [250, 50], [330, 120]]) {
        circle(ctx, x, y, 18);
        ctx.fill();
        circle(ctx, x + 20, y - 8, 22);
        ctx.fill();
        circle(ctx, x + 42, y, 16);
        ctx.fill();
      }
      break;
    }
    case "meadow": {
      ctx.fillStyle = grad(["#74c0fc", "#e7f5ff"], 0, 240);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#8ce99a";
      ctx.beginPath();
      ctx.moveTo(0, 250);
      ctx.quadraticCurveTo(140, 200, 260, 240);
      ctx.quadraticCurveTo(380, 270, 480, 220);
      ctx.lineTo(480, 360);
      ctx.lineTo(0, 360);
      ctx.fill();
      ctx.fillStyle = "#51cf66";
      ctx.fillRect(0, 300, W, 60);
      for (let x = 30; x < W; x += 70) {
        ctx.fillStyle = ["#ffd43b", "#ff8787", "#e599f7"][(x / 70) % 3 | 0];
        circle(ctx, x, 320 + ((x * 7) % 25), 4);
        ctx.fill();
      }
      break;
    }
    case "space": {
      ctx.fillStyle = grad(["#0b0c2a", "#2b1d52"]);
      ctx.fillRect(0, 0, W, H);
      for (let k = 0; k < 90; k++) {
        const x = (k * 97) % W;
        const y = (k * 61 + (k % 7) * 13) % H;
        ctx.fillStyle = k % 5 ? "rgba(255,255,255,.8)" : "#ffe066";
        ctx.fillRect(x, y, k % 3 ? 1.5 : 2.5, k % 3 ? 1.5 : 2.5);
      }
      circle(ctx, 400, 290, 34);
      ctx.fillStyle = "#b197fc";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(400, 290, 56, 12, -0.3, 0, Math.PI * 2);
      ctx.strokeStyle = "#e5dbff";
      ctx.lineWidth = 3;
      ctx.stroke();
      break;
    }
    case "underwater": {
      ctx.fillStyle = grad(["#3bc9db", "#0b7285"]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#e9c46a";
      ctx.beginPath();
      ctx.moveTo(0, 330);
      ctx.quadraticCurveTo(240, 300, 480, 330);
      ctx.lineTo(480, 360);
      ctx.lineTo(0, 360);
      ctx.fill();
      ctx.strokeStyle = "#2f9e44";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (const x of [40, 60, 420, 445]) {
        ctx.beginPath();
        ctx.moveTo(x, 335);
        ctx.quadraticCurveTo(x - 15, 290, x + 5, 250);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,255,255,.6)";
      ctx.lineWidth = 1.5;
      for (const [x, y, r] of [[120, 200, 5], [128, 170, 3.5], [350, 120, 4], [356, 95, 2.5]]) {
        circle(ctx, x, y, r);
        ctx.stroke();
      }
      break;
    }
    default:
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
  }
}

// ---- Klang: Töne und Geräusche werden beim Abspielen im Browser erzeugt (WebAudio) ----
let audioCtx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    if (!audioCtx) {
      const A = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!A) return null;
      audioCtx = new A();
    }
    if (audioCtx.state === "suspended") void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

type Instrument = { type: OscillatorType; attack: number; decay: boolean; filter?: number; harmonic?: number };
const INSTRUMENTS: Record<string, Instrument> = {
  piano: { type: "triangle", attack: 0.005, decay: true },
  organ: { type: "sine", attack: 0.02, decay: false, harmonic: 0.5 },
  guitar: { type: "sawtooth", attack: 0.005, decay: true, filter: 1800 },
  flute: { type: "sine", attack: 0.08, decay: false },
  synth: { type: "square", attack: 0.01, decay: false, filter: 3000 },
  bass: { type: "sawtooth", attack: 0.01, decay: true, filter: 600 },
};

function playNote(ac: AudioContext, out: GainNode, midi: number, sec: number, instr: string) {
  const ins = INSTRUMENTS[instr] || INSTRUMENTS.piano;
  const t0 = ac.currentTime;
  const dur = Math.max(0.05, sec);
  const freq = 440 * Math.pow(2, (midi - 69) / 12) * (instr === "bass" ? 0.5 : 1);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.35, t0 + ins.attack);
  if (ins.decay) g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(dur, 1.6) + 0.05);
  else {
    g.gain.setValueAtTime(0.3, t0 + Math.max(ins.attack, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  let node: AudioNode = g;
  if (ins.filter) {
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = ins.filter;
    g.connect(f);
    node = f;
  }
  node.connect(out);
  const oscs = [ac.createOscillator()];
  oscs[0].type = ins.type;
  oscs[0].frequency.value = freq;
  if (ins.harmonic) {
    const h = ac.createOscillator();
    h.type = "sine";
    h.frequency.value = freq * 2;
    const hg = ac.createGain();
    hg.gain.value = ins.harmonic;
    h.connect(hg);
    hg.connect(g);
    oscs.push(h);
  }
  oscs[0].connect(g);
  for (const o of oscs) {
    o.start(t0);
    o.stop(t0 + dur + 0.1);
  }
}

function noise(ac: AudioContext, sec: number) {
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * sec), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  return src;
}

function playSound(ac: AudioContext, out: GainNode, name: string) {
  const t0 = ac.currentTime;
  const env = (peak: number, len: number) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    g.connect(out);
    return g;
  };
  const tone = (type: OscillatorType, f0: number, f1: number, len: number, peak: number) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + len);
    o.connect(env(peak, len));
    o.start(t0);
    o.stop(t0 + len + 0.05);
  };
  switch (name) {
    case "drum": {
      tone("sine", 160, 45, 0.35, 0.8);
      const n = noise(ac, 0.08);
      n.connect(env(0.25, 0.08));
      n.start(t0);
      break;
    }
    case "clap": {
      const n = noise(ac, 0.2);
      const f = ac.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1500;
      f.Q.value = 0.8;
      n.connect(f);
      f.connect(env(0.9, 0.18));
      n.start(t0);
      break;
    }
    case "bell":
      tone("sine", 1320, 1310, 1.4, 0.3);
      tone("sine", 2640, 2630, 0.8, 0.12);
      break;
    case "pop":
      tone("sine", 300, 1200, 0.08, 0.5);
      break;
    case "laser":
      tone("square", 1600, 120, 0.3, 0.15);
      break;
    case "jump":
      tone("triangle", 260, 780, 0.22, 0.4);
      break;
    default:
      // beep
      tone("sine", 880, 880, 0.18, 0.35);
  }
}

export default function StageView({ ops }: { ops: StageOp[] }) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext("2d")!;
    const pen = document.createElement("canvas");
    pen.width = W * dpr;
    pen.height = H * dpr;
    const pctx = pen.getContext("2d")!;
    pctx.scale(dpr, dpr);
    pctx.lineCap = "round";
    pctx.lineJoin = "round";
    const bg = document.createElement("canvas");
    bg.width = W * dpr;
    bg.height = H * dpr;
    const bctx = bg.getContext("2d")!;
    bctx.scale(dpr, dpr);
    drawBackdrop(bctx, "white");
    const s: Sprite = {
      x: 0,
      y: 0,
      dir: 90,
      pen: false,
      color: "#212529",
      width: 3,
      say: "",
      bubble: "say",
      costume: "arrow",
      size: 100,
      visible: true,
    };
    // Klang nur einrichten, wenn das Programm Töne nutzt
    const usesSound = ops.some((o) => o[0] === "note" || o[0] === "sound");
    const ac = usesSound ? audio() : null;
    const master = ac ? ac.createGain() : null;
    if (ac && master) {
      master.gain.value = 1;
      master.connect(ac.destination);
    }
    let instrument = "piano";
    // Abspieldauer: Bewegungen insgesamt höchstens ~3 s, Warten zählt extra
    const moves = ops.filter((o) => o[0] === "to" || o[0] === "dir").length;
    const perOp = moves ? Math.min(250, 3000 / moves) : 0;
    let i = 0;
    let anim: { from: [number, number]; to: [number, number]; t0: number; dur: number } | null = null;
    let waitUntil = 0;
    let raf = 0;

    const render = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(bg, 0, 0);
      ctx.drawImage(pen, 0, 0);
      ctx.scale(dpr, dpr);
      if (anim && s.pen) {
        // Laufende Strecke nur anzeigen, noch nicht festschreiben
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx(anim.from[0]), sy(anim.from[1]));
        ctx.lineTo(sx(s.x), sy(s.y));
        ctx.stroke();
      }
      drawFigure(ctx, s);
      drawBubble(ctx, s);
    };

    const line = (a: [number, number], b: [number, number]) => {
      if (!s.pen) return;
      pctx.strokeStyle = s.color;
      pctx.lineWidth = s.width;
      pctx.beginPath();
      pctx.moveTo(sx(a[0]), sy(a[1]));
      pctx.lineTo(sx(b[0]), sy(b[1]));
      pctx.stroke();
    };

    const step = (now: number) => {
      let budget = 400; // Befehle pro Bild ohne Animation
      while (budget-- > 0) {
        if (now < waitUntil) break;
        if (anim) {
          const p = Math.min(1, (now - anim.t0) / anim.dur);
          s.x = anim.from[0] + (anim.to[0] - anim.from[0]) * p;
          s.y = anim.from[1] + (anim.to[1] - anim.from[1]) * p;
          if (p < 1) break;
          // Fertige Strecke in einem Zug auf die Stiftebene (saubere Linie)
          line(anim.from, anim.to);
          anim = null;
          continue;
        }
        if (i >= ops.length) break;
        const op = ops[i++];
        switch (op[0]) {
          case "glide": {
            const dur = Number(op[3]) * 1000;
            if (dur > 0) anim = { from: [s.x, s.y], to: [op[1], op[2]], t0: now, dur };
            else {
              line([s.x, s.y], [op[1], op[2]]);
              s.x = op[1];
              s.y = op[2];
            }
            break;
          }
          case "to":
            if (perOp >= 8) anim = { from: [s.x, s.y], to: [op[1], op[2]], t0: now, dur: perOp };
            else {
              line([s.x, s.y], [op[1], op[2]]);
              s.x = op[1];
              s.y = op[2];
            }
            break;
          case "jump":
            line([s.x, s.y], [op[1], op[2]]);
            s.x = op[1];
            s.y = op[2];
            break;
          case "dir":
            s.dir = op[1];
            if (perOp >= 8) waitUntil = now + perOp / 2;
            break;
          case "pen":
            s.pen = !!op[1];
            break;
          case "color":
            s.color = String(op[1]);
            break;
          case "width":
            s.width = Number(op[1]) || 1;
            break;
          case "clear":
            pctx.clearRect(0, 0, W, H);
            break;
          case "say":
          case "think":
            s.say = String(op[1] ?? "");
            s.bubble = op[0];
            break;
          case "costume":
            s.costume = String(op[1]);
            break;
          case "size":
            s.size = Number(op[1]) || 100;
            break;
          case "visible":
            s.visible = !!op[1];
            break;
          case "backdrop":
            drawBackdrop(bctx, String(op[1]));
            break;
          case "stamp":
            pctx.save();
            drawFigure(pctx, s);
            pctx.restore();
            break;
          case "note":
            if (ac && master) playNote(ac, master, Number(op[1]), Number(op[2]), instrument);
            break;
          case "sound":
            if (ac && master) playSound(ac, master, String(op[1]));
            break;
          case "instrument":
            instrument = String(op[1]);
            break;
          case "volume":
            if (master) master.gain.value = Math.max(0, Math.min(1, Number(op[1]) / 100));
            break;
          case "wait":
            waitUntil = now + Number(op[1]) * 1000;
            break;
        }
        if (anim || now < waitUntil) break;
      }
      render();
      if (i < ops.length || anim || now < waitUntil) raf = requestAnimationFrame(step);
    };
    render();
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (master) {
        try {
          master.disconnect();
        } catch {
          /* schon getrennt */
        }
      }
    };
  }, [ops, replay]);

  return (
    <div className={classes.stage}>
      <canvas ref={canvas} className={classes.stageCanvas} style={{ aspectRatio: `${W} / ${H}` }} aria-label={t("Stage")} role="img" />
      <Tooltip label={t("Play again")} withinPortal>
        <ActionIcon className={classes.stageReplay} variant="default" size="sm" onClick={() => setReplay((n) => n + 1)} aria-label={t("Play again")}>
          <IconPlayerPlay size={14} />
        </ActionIcon>
      </Tooltip>
    </div>
  );
}
