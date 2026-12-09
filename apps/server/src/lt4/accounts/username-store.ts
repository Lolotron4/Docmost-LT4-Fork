// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ein Benutzername gehört entweder
 *  - einem Konto ohne E-Mail (Adresse name@benutzer.invalid) oder
 *  - als Zusatz einem Konto mit E-Mail (Tabelle lt4_usernames).
 * Beide Orte zusammen sind pro Workspace eindeutig.
 */
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { isUsernameEmail, normalizeUsername, usernameToEmail } from './username';

type Db = Pick<KyselyDB, 'selectFrom'>;

/** Ist der Benutzername (außer bei `exceptUserId`) schon vergeben? */
export async function isUsernameTaken(
  db: Db,
  workspaceId: string,
  username: string,
  exceptUserId?: string,
): Promise<boolean> {
  const name = normalizeUsername(username);
  let q1 = db
    .selectFrom('users')
    .select('id')
    .where('workspaceId', '=', workspaceId)
    .where((eb) => eb.fn('lower', ['email']), '=', usernameToEmail(name));
  if (exceptUserId) q1 = q1.where('id', '!=', exceptUserId);
  if (await q1.executeTakeFirst()) return true;

  let q2 = db
    .selectFrom('lt4Usernames')
    .select('userId')
    .where('workspaceId', '=', workspaceId)
    .where('username', '=', name);
  if (exceptUserId) q2 = q2.where('userId', '!=', exceptUserId);
  return !!(await q2.executeTakeFirst());
}

/** Konto mit E-Mail, das diesen zusätzlichen Benutzernamen trägt. */
export async function findUserIdByExtraUsername(
  db: Db,
  workspaceId: string,
  username: string,
): Promise<string | null> {
  const row = await db
    .selectFrom('lt4Usernames')
    .select('userId')
    .where('workspaceId', '=', workspaceId)
    .where('username', '=', normalizeUsername(username))
    .executeTakeFirst();
  return row?.userId ?? null;
}

/** Benutzername eines Kontos (aus der Platzhalter-Adresse oder der Zusatztabelle). */
export async function usernameOf(
  db: Db,
  user: { id: string; email: string; workspaceId: string },
): Promise<string | null> {
  if (isUsernameEmail(user.email)) return user.email.split('@')[0].toLowerCase();
  const row = await db
    .selectFrom('lt4Usernames')
    .select('username')
    .where('userId', '=', user.id)
    .where('workspaceId', '=', user.workspaceId)
    .executeTakeFirst();
  return row?.username ?? null;
}
