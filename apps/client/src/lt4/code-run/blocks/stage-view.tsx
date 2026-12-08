// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bühne für Blockprogramme: spielt die gesammelten Befehle der Figur ab
 * (bewegen, drehen, zeichnen, sagen, warten). 480 × 360 Punkte, Mitte = 0/0,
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

type Sprite = { x: number; y: number; dir: number; pen: boolean; color: string; width: number; say: string };

function sx(x: number) {
  return W / 2 + x;
}
function sy(y: number) {
  return H / 2 - y;
}

function drawSprite(ctx: CanvasRenderingContext2D, s: Sprite) {
  ctx.save();
  ctx.translate(sx(s.x), sy(s.y));
  ctx.rotate(((s.dir - 90) * Math.PI) / 180);
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-10, -11);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, 11);
  ctx.closePath();
  ctx.fillStyle = "#4c97ff";
  ctx.strokeStyle = "#1c4f99";
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  if (s.say) {
    const text = s.say.length > 80 ? `${s.say.slice(0, 77)}…` : s.say;
    ctx.font = "14px sans-serif";
    const w = Math.min(220, ctx.measureText(text).width + 16);
    const bx = Math.max(4, Math.min(W - w - 4, sx(s.x) + 14));
    const by = Math.max(4, sy(s.y) - 52);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#adb5bd";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    (ctx as any).roundRect ? (ctx as any).roundRect(bx, by, w, 28, 10) : ctx.rect(bx, by, w, 28);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#212529";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + 8, by + 14, w - 16);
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
    const s: Sprite = { x: 0, y: 0, dir: 90, pen: false, color: "#212529", width: 3, say: "" };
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
      drawSprite(ctx, s);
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
            s.say = String(op[1] ?? "");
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
    return () => cancelAnimationFrame(raf);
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
