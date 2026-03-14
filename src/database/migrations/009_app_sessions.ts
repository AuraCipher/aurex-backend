import { Pool } from 'pg';

export const name = '009_app_sessions';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating app_sessions table...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opened_at TIMESTAMPTZ DEFAULT NOW(),
      voice_verified BOOLEAN DEFAULT FALSE,
      voice_score FLOAT,
      device_info TEXT,
      ip_address TEXT
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_app_sessions_user_id
      ON app_sessions(user_id)
  `);

  console.log('✅ App sessions migration complete');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Reverting app sessions migration...');
  await pool.query(`DROP TABLE IF EXISTS app_sessions CASCADE`);
  console.log('✅ Revert complete');
}
