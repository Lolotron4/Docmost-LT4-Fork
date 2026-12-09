// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Regeln für Anmeldedaten im Profil (gespeichert in workspaces.settings.security.accountPolicy).
import { KyselyDB } from '@docmost/db/types/kysely.types';

export type AccountPolicy = {
  /** Mitglieder dürfen ihre E-Mail-Adresse nicht entfernen (nur noch Benutzername). */
  preventEmailRemoval: boolean;
};

export const DEFAULT_ACCOUNT_POLICY: AccountPolicy = { preventEmailRemoval: false };

export function normalizeAccountPolicy(raw: any): AccountPolicy {
  return { preventEmailRemoval: raw?.preventEmailRemoval === true };
}

export async function getAccountPolicy(db: KyselyDB, workspaceId: string): Promise<AccountPolicy> {
  const ws = await db
    .selectFrom('workspaces')
    .select('settings')
    .where('id', '=', workspaceId)
    .executeTakeFirst();
  return normalizeAccountPolicy((ws?.settings as any)?.security?.accountPolicy);
}
