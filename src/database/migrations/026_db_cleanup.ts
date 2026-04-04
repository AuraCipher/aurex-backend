import { Pool } from 'pg';

export const name = '026_db_cleanup';

export async function up(pool: Pool): Promise<void> {
  console.log('🧹 Migration 026: Cleaning up dev database schema...');

  // 1. DROP voice_passphrase_text column from users
  await pool.query('ALTER TABLE users DROP COLUMN IF EXISTS voice_passphrase_text');

  // 2. DROP voice_embedding column from users (pgvector vector type, dead)
  await pool.query('ALTER TABLE users DROP COLUMN IF EXISTS voice_embedding');

  // 3. UPDATE engine value in voice_registrations
  await pool.query("UPDATE voice_registrations SET engine = 'wespeaker-resnet221' WHERE engine = 'ecapa-tdnn'");

  // 4. ALTER engine column default in voice_registrations
  await pool.query("ALTER TABLE voice_registrations ALTER COLUMN engine SET DEFAULT 'wespeaker-resnet221'");

  console.log('Migration 026: Cleanup complete');
}

export async function down(pool: Pool): Promise<void> {
  // Restore voice_passphrase_text
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS voice_passphrase_text TEXT');

  // Restore engine default
  await pool.query("ALTER TABLE voice_registrations ALTER COLUMN engine SET DEFAULT 'ecapa-tdnn'");
}
