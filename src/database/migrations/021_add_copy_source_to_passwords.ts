import { Pool } from 'pg';

export const name = '021_add_copy_source_to_passwords';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE passwords
    ADD COLUMN IF NOT EXISTS copied_from INTEGER REFERENCES passwords(id) ON DELETE SET NULL
  `);
  console.log('✅ Migration 021 complete');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE passwords DROP COLUMN IF EXISTS copied_from`);
}
