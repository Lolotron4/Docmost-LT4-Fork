// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import type { TFunction } from "i18next";

const SYSTEM_ROLE_NAMES: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/** Anzeigename einer Rolle; eingebaute Rollen übersetzt, solange sie nicht umbenannt sind. */
export function roleLabel(
  t: TFunction,
  role: { key: string; name: string },
): string {
  const system = SYSTEM_ROLE_NAMES[role.key];
  if (system && (role.name === system || !role.name)) return t(system);
  return role.name;
}
