// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Textmaße und Bild-Export des Mindmap-Blocks. Nur relative Importe
 * (wird auch von der Client-App gebaut).
 */
import type { MindmapLayoutResult, MindmapMeasure } from "@docmost/editor-ext";

export const MINDMAP_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export type LevelStyle = { size: number; weight: number; padX: number; padY: number; maxW: number; minW: number; radius: number };

export function levelStyle(depth: number): LevelStyle {
  if (depth === 0) return { size: 18, weight: 700, padX: 20, padY: 13, maxW: 240, minW: 90, radius: 14 };
  if (depth === 1) return { size: 15, weight: 600, padX: 14, padY: 9, maxW: 210, minW: 48, radius: 10 };
  return { size: 14, weight: 400, padX: 10, padY: 6, maxW: 200, minW: 36, radius: 8 };
}

export const lineHeight = (size: number) => Math.round(size * 1.3);

let ctx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, weight: number) {
  if (!ctx) {
    const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    ctx = canvas?.getContext("2d") ?? null;
  }
  if (!ctx) return text.length * size * 0.55;
  ctx.font = `${weight} ${size}px ${MINDMAP_FONT}`;
  return ctx.measureText(text).width;
}

/** Text in Zeilen umbrechen (Wörter, zu lange Wörter zeichenweise) */
export function wrapText(text: string, size: number, weight: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const cand = line ? `${line} ${word}` : word;
      if (textWidth(cand, size, weight) <= maxW) {
        line = cand;
        continue;
      }
      if (line) out.push(line);
      // Wort selbst zu lang: hart umbrechen
      let rest = word;
      while (textWidth(rest, size, weight) > maxW && rest.length > 1) {
        let cut = rest.length - 1;
        while (cut > 1 && textWidth(rest.slice(0, cut), size, weight) > maxW) cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    out.push(line);
  }
  while (out.length > 1 && out[out.length - 1] === "") out.pop();
  return out.slice(0, 30);
}

/** Maßfunktion für layoutMindmap; placeholder ersetzt leeren Text */
export function createMeasure(placeholder: (depth: number) => string): MindmapMeasure {
  const cache = new Map<string, { w: number; h: number; lines: string[] }>();
  return (text, depth) => {
    const st = levelStyle(depth);
    const shown = text.trim() ? text : placeholder(depth);
    const key = `${depth > 1 ? 2 : depth}|${shown}`;
    let m = cache.get(key);
    if (!m) {
      const lines = wrapText(shown, st.size, st.weight, st.maxW);
      const w = Math.max(st.minW, ...lines.map((l) => textWidth(l, st.size, st.weight))) + st.padX * 2;
      const h = lines.length * lineHeight(st.size) + st.padY * 2;
      m = { w: Math.ceil(w), h: Math.ceil(h), lines };
      if (cache.size > 2000) cache.clear();
      cache.set(key, m);
    }
    return m;
  };
}

export function withAlpha(hex: string, alpha: number) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  h = h.slice(0, 6);
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${h}${a}`;
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type ExportColors = { background: string; text: string; rootFill: string; rootText: string; nodeFill: string };

export const LIGHT_EXPORT: ExportColors = {
  background: "#ffffff",
  text: "#212529",
  rootFill: "#228be6",
  rootText: "#ffffff",
  nodeFill: "#ffffff",
};

/** Eigenständiges SVG (für Bild-Download) */
export function mindmapToSvg(res: MindmapLayoutResult, title: string, colors: ExportColors = LIGHT_EXPORT): string {
  const pad = 32;
  const titleH = title ? 40 : 0;
  const { minX, minY, maxX, maxY } = res.bounds;
  const w = Math.ceil(maxX - minX + pad * 2);
  const h = Math.ceil(maxY - minY + pad * 2 + titleH);
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family='${MINDMAP_FONT}'>`,
    `<rect width="100%" height="100%" fill="${colors.background}"/>`,
  );
  if (title) {
    parts.push(`<text x="${pad}" y="${pad + 14}" font-size="20" font-weight="700" fill="${colors.text}">${esc(title)}</text>`);
  }
  parts.push(`<g transform="translate(${pad - minX},${pad + titleH - minY})">`);
  for (const e of res.edges) {
    const sw = e.depth <= 1 ? 3 : e.depth === 2 ? 2 : 1.5;
    parts.push(`<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${sw}" stroke-linecap="round"/>`);
  }
  for (const b of res.boxes) {
    const st = levelStyle(b.depth);
    const x = b.x - b.w / 2;
    const y = b.y - b.h / 2;
    const fill = b.depth === 0 ? colors.rootFill : b.depth === 1 ? withAlpha(b.color, 0.16) : colors.nodeFill;
    const stroke = b.depth === 0 ? colors.rootFill : b.color;
    if (b.depth === 1) parts.push(`<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="${st.radius}" fill="${colors.nodeFill}"/>`);
    parts.push(
      `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="${st.radius}" fill="${fill}" stroke="${stroke}" stroke-width="${b.depth === 1 ? 2 : 1.5}"/>`,
    );
    const lh = lineHeight(st.size);
    const textColor = b.depth === 0 ? colors.rootText : colors.text;
    b.lines.forEach((line, i) => {
      const ty = y + st.padY + lh * i + lh / 2;
      parts.push(
        `<text x="${b.x}" y="${ty}" text-anchor="middle" dominant-baseline="central" font-size="${st.size}" font-weight="${st.weight}" fill="${textColor}">${esc(line)}</text>`,
      );
    });
    if (b.hidden) {
      const cx = b.side === 1 ? x + b.w + 12 : x - 12;
      parts.push(
        `<circle cx="${cx}" cy="${b.y}" r="10" fill="${colors.nodeFill}" stroke="${b.color}" stroke-width="1.5"/>`,
        `<text x="${cx}" y="${b.y}" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="${b.color}">${b.hidden}</text>`,
      );
    }
  }
  parts.push("</g></svg>");
  return parts.join("");
}

/** SVG in PNG umwandeln (doppelte Auflösung) */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("SVG konnte nicht gezeichnet werden"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(img.width * scale);
    canvas.height = Math.ceil(img.height * scale);
    const c = canvas.getContext("2d")!;
    c.scale(scale, scale);
    c.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG fehlgeschlagen"))), "image/png"),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFileName(name: string) {
  return (name || "Mindmap").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80).trim() || "Mindmap";
}
