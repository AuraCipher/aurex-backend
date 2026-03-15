import { Pool } from 'pg';

export const name = '010_voice_embedding_bytes';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Adding BYTEA voice embedding column (pgvector-free fallback)...');

  // Add voice_embedding_bytes BYTEA — stores Resemblyzer 256-dim float32 array
  // as raw bytes (256 * 4 = 1024 bytes). Always available, no pgvector needed.
  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS voice_embedding_bytes BYTEA,
      ADD COLUMN IF NOT EXISTS voice_passphrase_text TEXT
  `);

  console.log('✅ voice_embedding_bytes + voice_passphrase_text columns added');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Removing BYTEA voice embedding columns...');
  await pool.query(`
    ALTER TABLE users
      DROP COLUMN IF EXISTS voice_embedding_bytes,
      DROP COLUMN IF EXISTS voice_passphrase_text
  `);
  console.log('✅ Revert complete');
}
