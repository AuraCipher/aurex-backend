import { Pool } from 'pg';

export const name = '023_voice_speechbrain_schema';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 023: Updating voice schema for SpeechBrain ECAPA-TDNN...');

  // Add language preference column — 'en' or 'ur' (Roman Urdu)
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS voice_language VARCHAR(10) DEFAULT 'en',
      ADD COLUMN IF NOT EXISTS voice_calibration_samples INTEGER DEFAULT 0,
      ADD COLUMN IF NOT EXISTS voice_passphrase_samples INTEGER DEFAULT 0
  `);

  // Note: voice_embedding_bytes BYTEA stays as-is.
  // Resemblyzer was 256-dim float32 = 1024 bytes.
  // ECAPA-TDNN is 192-dim float32 = 768 bytes.
  // BYTEA is variable length — no schema change needed for the column itself.
  // Existing embeddings (Resemblyzer) will be incompatible — users must re-register.
  // This is expected and acceptable since we only have test users.

  // Add registration method tracking to voice_registrations table
  await pool.query(`
    ALTER TABLE voice_registrations
      ADD COLUMN IF NOT EXISTS engine VARCHAR(20) DEFAULT 'ecapa-tdnn',
      ADD COLUMN IF NOT EXISTS calibration_samples INTEGER DEFAULT 0,
      ADD COLUMN IF NOT EXISTS passphrase_samples INTEGER DEFAULT 0,
      ADD COLUMN IF NOT EXISTS language VARCHAR(10) DEFAULT 'en'
  `);

  // Clear all existing voice registrations — Resemblyzer embeddings are incompatible
  // Users (hassan123, ruffwork496) must re-register with SpeechBrain.
  // ONLY do this if you have NO production users. Test-only environment.
  await pool.query(`
    UPDATE users SET
      voice_embedding_bytes = NULL,
      voice_passphrase_text = NULL,
      voice_passphrase = NULL,
      voice_registered = FALSE,
      voice_registered_at = NULL,
      voice_calibration_samples = 0,
      voice_passphrase_samples = 0
    WHERE voice_registered = TRUE
  `);

  console.log('⚠️  All existing voice registrations cleared (engine migration)');
  console.log('    Users must re-register voice with new SpeechBrain system.');
  console.log('✅ Migration 023 complete');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users
      DROP COLUMN IF EXISTS voice_language,
      DROP COLUMN IF EXISTS voice_calibration_samples,
      DROP COLUMN IF EXISTS voice_passphrase_samples
  `);
  await pool.query(`
    ALTER TABLE voice_registrations
      DROP COLUMN IF EXISTS engine,
      DROP COLUMN IF EXISTS calibration_samples,
      DROP COLUMN IF EXISTS passphrase_samples,
      DROP COLUMN IF EXISTS language
  `);
  console.log('✅ Migration 023 reverted');
}
