import { Pool } from 'pg';

export const name = '025_add_voice_threshold';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 025: Adding voice_threshold to users...');

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS voice_threshold FLOAT DEFAULT 0.72
  `);

  console.log('Migration 025: voice_threshold column added');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users DROP COLUMN IF EXISTS voice_threshold
  `);
}
