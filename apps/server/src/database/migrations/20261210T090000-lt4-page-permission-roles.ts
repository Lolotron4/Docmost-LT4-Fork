// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Seitenrechte für Rollen und "@everyone": page_permissions bekommt einen
// Rollenschlüssel. 'owner'/'admin'/'member' oder UUID einer eigenen Rolle
// (lt4_roles.key), '*' = alle mit Zugriff auf den Bereich.
// Pro Eintrag genau eins von user_id, group_id, lt4_role_key.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('page_permissions')
    .addColumn('lt4_role_key', 'varchar')
    .execute();

  await db.schema
    .alterTable('page_permissions')
    .dropConstraint('allow_either_user_id_or_group_id_check')
    .execute();

  await db.schema
    .alterTable('page_permissions')
    .addCheckConstraint(
      'allow_either_user_id_or_group_id_check',
      sql`(
        (CASE WHEN user_id IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN group_id IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN lt4_role_key IS NOT NULL THEN 1 ELSE 0 END)
      ) = 1`,
    )
    .execute();

  await db.schema
    .alterTable('page_permissions')
    .addUniqueConstraint('page_access_lt4_role_unique', [
      'page_access_id',
      'lt4_role_key',
    ])
    .execute();

  await db.schema
    .createIndex('idx_page_permissions_lt4_role')
    .on('page_permissions')
    .column('lt4_role_key')
    .where(sql.ref('lt4_role_key'), 'is not', null)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db
    .deleteFrom('page_permissions')
    .where('lt4_role_key', 'is not', null)
    .execute();
  await db.schema
    .dropIndex('idx_page_permissions_lt4_role')
    .ifExists()
    .execute();
  await db.schema
    .alterTable('page_permissions')
    .dropConstraint('page_access_lt4_role_unique')
    .execute();
  await db.schema
    .alterTable('page_permissions')
    .dropConstraint('allow_either_user_id_or_group_id_check')
    .execute();
  await db.schema
    .alterTable('page_permissions')
    .addCheckConstraint(
      'allow_either_user_id_or_group_id_check',
      sql`((user_id IS NOT NULL AND group_id IS NULL) OR (user_id IS NULL AND group_id IS NOT NULL))`,
    )
    .execute();
  await db.schema
    .alterTable('page_permissions')
    .dropColumn('lt4_role_key')
    .execute();
}
