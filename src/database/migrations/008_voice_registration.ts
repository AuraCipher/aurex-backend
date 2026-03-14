import { Pool } from 'pg';

export const name = '008_voice_registration';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Updating users table for voice registration...');

  await pool.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS first_login_completed BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS voice_registered BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS voice_registered_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS voice_passphrase TEXT,
      ADD COLUMN IF NOT EXISTS voice_registration_device TEXT
  `);

  // Check if pgvector is available
  const extensionCheck = await pool.query(`
    SELECT name FROM pg_available_extensions WHERE name = 'vector'
  `);
  const pgvectorAvailable = extensionCheck.rows.length > 0;

  if (pgvectorAvailable) {
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS voice_embedding vector(256)`);
  }

  console.log('📊 Creating voice_registrations log table...');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS voice_registrations (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registered_at TIMESTAMPTZ DEFAULT NOW(),
      device_info TEXT,
      sample_duration_ms INTEGER,
      passphrase_used TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
      failure_reason TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_voice_registrations_user_id
      ON voice_registrations(user_id)
  `);

  console.log('✅ Voice registration migration complete');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Reverting voice registration migration...');
  await pool.query(`DROP TABLE IF EXISTS voice_registrations CASCADE`);
  await pool.query(`
    ALTER TABLE users
      DROP COLUMN IF EXISTS first_login_completed,
      DROP COLUMN IF EXISTS voice_registered,
      DROP COLUMN IF EXISTS voice_registered_at,
      DROP COLUMN IF EXISTS voice_embedding,
      DROP COLUMN IF EXISTS voice_passphrase,
      DROP COLUMN IF EXISTS voice_registration_device
  `);
  console.log('✅ Revert complete');
}
