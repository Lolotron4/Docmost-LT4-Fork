// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Push-Benachrichtigungen:
//  - lt4_push_vapid: automatisch erzeugtes VAPID-Schlüsselpaar (nur wenn keine
//    Schlüssel per Umgebungsvariable gesetzt sind). Genau eine Zeile (id = 1).
//  - lt4_push_devices: Geräte einer Person. kind = 'web' (Browser, Web Push mit
//    endpoint/p256dh/auth) oder 'app' (LT4-Docs Client, holt Meldungen selbst ab;
//    token_hash = SHA-256 des Gerätetokens, pair_code_hash solange noch nicht gekoppelt).
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_push_vapid')
    .addColumn('id', 'integer', (col) => col.primaryKey())
    .addColumn('public_key', 'text', (col) => col.notNull())
    .addColumn('private_key', 'text', (col) => col.notNull())
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createTable('lt4_push_devices')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('kind', 'varchar', (col) => col.notNull())
    .addColumn('label', 'varchar')
    .addColumn('endpoint', 'text')
    .addColumn('p256dh', 'text')
    .addColumn('auth', 'text')
    .addColumn('token_hash', 'varchar')
    .addColumn('pair_code_hash', 'varchar')
    .addColumn('pair_expires_at', 'timestamptz')
    .addColumn('cursor_at', 'timestamptz')
    .addColumn('failures', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('last_used_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createIndex('idx_lt4_push_devices_user')
    .on('lt4_push_devices')
    .column('user_id')
    .execute();
  await db.schema
    .createIndex('uq_lt4_push_devices_endpoint')
    .on('lt4_push_devices')
    .column('endpoint')
    .unique()
    .where(sql.ref('endpoint'), 'is not', null)
    .execute();
  await db.schema
    .createIndex('uq_lt4_push_devices_token')
    .on('lt4_push_devices')
    .column('token_hash')
    .unique()
    .where(sql.ref('token_hash'), 'is not', null)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_push_devices').ifExists().execute();
  await db.schema.dropTable('lt4_push_vapid').ifExists().execute();
}
