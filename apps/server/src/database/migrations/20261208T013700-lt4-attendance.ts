// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Sitzplan & Anwesenheit: ein Eintrag pro Tag, Person und Sitzplan-Block.
// Die Personen selbst (Name, evtl. verknüpftes Konto) stehen im Seiteninhalt;
// person_id ist die ID aus dem Block. user_id wird beim Eintragen aus dem
// Block übernommen, damit Lernende ihre eigene Anwesenheit finden.
// Dazu das Rollenrecht "attendance" für Rollen, die schon die Notenübersicht
// aller Bereiche sehen.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_attendance')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('seating_id', 'varchar', (col) => col.notNull())
    .addColumn('date', 'date', (col) => col.notNull())
    .addColumn('person_id', 'varchar', (col) => col.notNull())
    .addColumn('user_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('status', 'varchar', (col) => col.notNull())
    .addColumn('note', 'varchar')
    .addColumn('recorded_by', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_attendance_page_seating_date_person', [
      'page_id',
      'seating_id',
      'date',
      'person_id',
    ])
    .execute();

  await db.schema
    .createIndex('idx_lt4_attendance_page_seating')
    .on('lt4_attendance')
    .columns(['page_id', 'seating_id'])
    .execute();

  await sql`
    UPDATE lt4_roles
    SET permissions = permissions || '["attendance"]'::jsonb
    WHERE jsonb_typeof(permissions) = 'array'
      AND permissions ? 'grades'
      AND NOT permissions ? 'attendance'
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_attendance').ifExists().execute();
  await sql`
    UPDATE lt4_roles
    SET permissions = permissions - 'attendance'
    WHERE jsonb_typeof(permissions) = 'array'
  `.execute(db);
}
