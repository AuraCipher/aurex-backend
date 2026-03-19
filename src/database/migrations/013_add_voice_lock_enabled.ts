import { Pool } from 'pg';

export const name = '013_add_voice_lock_enabled';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS voice_lock_enabled BOOLEAN NOT NULL DEFAULT FALSE
  `);
  console.log('✅ Migration 013 complete: voice_lock_enabled added');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users DROP COLUMN IF EXISTS voice_lock_enabled
  `);
}
