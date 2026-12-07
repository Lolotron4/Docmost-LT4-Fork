// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Peer-Feedback zu Freitext-Antworten: Lernende bewerten abgegebene Antworten
// anderer nach Kriterien. reviewer_key/target_key wie scope_key in
// lt4_freetext_answers (u:<userId> bzw. g:<groupId>).
// answer_snapshot = Stand der Antwort beim Verteilen (die Bewertung gehört dazu).
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_peer_reviews')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('freetext_id', 'varchar', (col) => col.notNull())
    .addColumn('reviewer_key', 'varchar', (col) => col.notNull())
    .addColumn('target_key', 'varchar', (col) => col.notNull())
    .addColumn('answer_snapshot', 'text', (col) => col.notNull().defaultTo(''))
    // open | draft | submitted
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('open'))
    .addColumn('ratings', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('praise', 'text')
    .addColumn('tip', 'text')
    // von der Lehrkraft ausgeblendet (z. B. unpassender Kommentar)
    .addColumn('hidden', 'boolean', (col) => col.notNull().defaultTo(false))
    // wer zuletzt geschrieben hat (bei Gruppen ein Mitglied)
    .addColumn('user_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('assigned_by_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('submitted_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_peer_reviews_pair', [
      'page_id',
      'freetext_id',
      'reviewer_key',
      'target_key',
    ])
    .execute();

  await db.schema
    .createIndex('idx_lt4_peer_reviews_block')
    .on('lt4_peer_reviews')
    .columns(['page_id', 'freetext_id'])
    .execute();

  // Pro Block: wann verteilt und ob die Lehrkraft das Feedback freigegeben hat
  await db.schema
    .createTable('lt4_peer_review_blocks')
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('freetext_id', 'varchar', (col) => col.notNull())
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('distributed_at', 'timestamptz')
    .addColumn('released_at', 'timestamptz')
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('lt4_peer_review_blocks_pk', ['page_id', 'freetext_id'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_peer_review_blocks').ifExists().execute();
  await db.schema.dropTable('lt4_peer_reviews').ifExists().execute();
}
