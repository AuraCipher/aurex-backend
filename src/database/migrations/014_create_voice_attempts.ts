import { Pool } from 'pg';

export const name = '014_create_voice_attempts';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_attempts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      success BOOLEAN NOT NULL DEFAULT FALSE,
      voice_score DECIMAL(5,4),
      passphrase_score DECIMAL(5,4),
      transcription TEXT,
      ip_address VARCHAR(45)
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_voice_attempts_user_id ON voice_attempts(user_id)`);
  console.log('✅ Migration 014 complete: voice_attempts table created');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`DROP TABLE IF EXISTS voice_attempts`);
}
