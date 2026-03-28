import { Pool } from 'pg';

export const name = '024_add_calibration_embedding_bytes';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 024: Adding voice_calibration_embedding_bytes to users...');
  
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS voice_calibration_embedding_bytes BYTEA
  `);
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users
      DROP COLUMN IF EXISTS voice_calibration_embedding_bytes
  `);
}
