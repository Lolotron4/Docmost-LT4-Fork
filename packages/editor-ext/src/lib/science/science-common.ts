// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Gemeinsames für die Chemie- und Physik-Blöcke: Speicherarten (wie
 * Lückentext/Rechenaufgaben), Antworten als "Schlüssel=Wert", Attribut-Helfer.
 */
import { lt4FieldDragStop } from '../lt4-field-drag';

export type SciSaveMode = 'person' | 'group' | 'all' | 'allEdit' | 'none';

export function normalizeSciSaveMode(raw: unknown): SciSaveMode {
  return (['person', 'group', 'all', 'allEdit', 'none'].includes(raw as string) ? raw : 'person') as SciSaveMode;
}

export const SCI_MAX_ANSWER_LENGTH = 200;

export function encodeSciAnswers(values: Record<string, string>): string[] {
  return Object.entries(values)
    .filter(([, v]) => typeof v === 'string' && v.trim())
    .map(([k, v]) => `${k}=${v.slice(0, SCI_MAX_ANSWER_LENGTH)}`);
}

export function decodeSciAnswers(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(raw)) return out;
  for (const a of raw) {
    if (typeof a !== 'string') continue;
    const i = a.indexOf('=');
    if (i <= 0) continue;
    out[a.slice(0, i)] = a.slice(i + 1);
  }
  return out;
}

export function createSciId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export const sciJsonAttr = <T,>(attr: string, key: string, def: () => T, normalize: (v: unknown) => T) => ({
  default: def(),
  parseHTML: (el: HTMLElement) => {
    const raw = el.getAttribute(attr);
    if (!raw) return def();
    try {
      return normalize(JSON.parse(raw));
    } catch {
      return def();
    }
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: JSON.stringify(attrs[key] ?? def()) }),
});

export const sciBoolAttr = (attr: string, key: string, def: boolean) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attr);
    return v === null ? def : v === 'true';
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(!!attrs[key]) }),
});

export const sciStrAttr = (attr: string, key: string, def = '') => ({
  default: def,
  parseHTML: (el: HTMLElement) => el.getAttribute(attr) ?? def,
  renderHTML: (attrs: Record<string, any>) => (attrs[key] !== undefined && attrs[key] !== '' ? { [attr]: String(attrs[key]) } : {}),
});

export const sciNumAttr = (attr: string, key: string, def: number) => ({
  default: def,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attr);
    const n = v === null ? def : Number(v);
    return Number.isFinite(n) ? n : def;
  },
  renderHTML: (attrs: Record<string, any>) => ({ [attr]: String(attrs[key] ?? def) }),
});

export const sciGroupIdsAttr = () =>
  sciJsonAttr<string[]>('data-group-ids', 'groupIds', () => [], (v) =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [],
  );

/** NodeView-Optionen: Eingaben im Block nicht an ProseMirror weitergeben. */
export const sciStopEvent =
  (marker: string) =>
  ({ event }: { event: Event }) => {
    const target = event.target as HTMLElement | null;
    if (!target) return false;
    const fieldDrag = lt4FieldDragStop(event);
    if (fieldDrag !== null) return fieldDrag;
    if (event.type === 'dragstart' || event.type === 'drop') return false;
    return !!target.closest?.(`input, textarea, select, button, label, [${marker}]`);
  };
