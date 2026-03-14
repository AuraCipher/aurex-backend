import { Pool } from 'pg';

export const name = '006_create_user_memory';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating user_memory table...');

  // Procedural memory — persistent facts Aurex knows about the user.
  // Each row is a key-value pair in a category. Confidence tracks how
  // sure Aurex is (1.0 = user explicitly stated it, lower = inferred).
  // UNIQUE on (user_id, key) ensures one value per fact per user —
  // updating a fact overwrites the old row, never duplicates it.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_memory (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category VARCHAR(100) NOT NULL,
      key VARCHAR(200) NOT NULL,
      value TEXT NOT NULL,
      confidence FLOAT DEFAULT 1.0,
      source VARCHAR(100),
      last_confirmed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE (user_id, key)
    )
  `);

  // Lookup all facts in a category for a user (e.g. all preferences)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_user_memory_user_category
    ON user_memory(user_id, category)
  `);

  console.log('✅ User memory table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping user_memory table...');
  await pool.query(`DROP TABLE IF EXISTS user_memory CASCADE`);
  console.log('✅ User memory table dropped');
}
