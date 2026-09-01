import { Pool } from 'pg';

export const name = '042_voice_note_columns';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Adding voice note columns to messages table...');

  await pool.query(`
    ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS audio_url TEXT,
    ADD COLUMN IF NOT EXISTS audio_duration_ms INTEGER,
    ADD COLUMN IF NOT EXISTS audio_transcription TEXT
  `);

  console.log('✅ Voice note columns added');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Removing voice note columns...');
  await pool.query(`
    ALTER TABLE messages
    DROP COLUMN IF EXISTS audio_url,
    DROP COLUMN IF EXISTS audio_duration_ms,
    DROP COLUMN IF EXISTS audio_transcription
  `);
  console.log('✅ Voice note columns removed');
}
