import { Pool } from 'pg';

export const name = '020_add_copy_source_to_notes';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE notes
    ADD COLUMN IF NOT EXISTS copied_from INTEGER REFERENCES notes(id) ON DELETE SET NULL
  `);
  console.log('✅ Migration 020 complete');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE notes DROP COLUMN IF EXISTS copied_from`);
}
