// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Physik-Formeln und Größennamen hübsch setzen (E_kin → E mit tiefgestelltem kin, * → ·, ^2 → ²). */
import type { ReactNode } from "react";

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };

export function prettyPhys(src: string): ReactNode[] {
  const s = String(src ?? "")
    .replace(/\*/g, "·")
    .replace(/\^\(?(-?\d+)\)?/g, (_m, e: string) => e.split("").map((c) => SUP[c] ?? c).join(""))
    .replace(/sqrt/g, "√")
    .replace(/\bpi\b/g, "π")
    .replace(/(\d)\.(\d)/g, "$1,$2");
  const out: ReactNode[] = [];
  const re = /([A-Za-zÄÖÜäöüα-ωΑ-ΩµΔ]+)_(\{[^}]*\}|[A-Za-z0-9äöü]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(
      <span key={k++}>
        <i>{m[1]}</i>
        <sub>{m[2].replace(/[{}]/g, "")}</sub>
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function PhysName({ name }: { name: string }) {
  return <span>{prettyPhys(name)}</span>;
}
