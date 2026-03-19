import { Pool } from 'pg';

export const name = '019_add_folder_category_to_notes';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE notes
    ADD COLUMN IF NOT EXISTS folder VARCHAR(100) DEFAULT 'General',
    ADD COLUMN IF NOT EXISTS category VARCHAR(100) DEFAULT 'Note'
  `);
  console.log('✅ Migration 019 complete');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE notes DROP COLUMN IF EXISTS folder, DROP COLUMN IF EXISTS category`);
}
