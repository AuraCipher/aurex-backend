import { Pool } from 'pg';

export const name = '004_create_conversations';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating conversations table...');

  // Stores each conversation session between a user and Aurex.
  // Every chat session gets its own row so we can list, resume, and title them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(500),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Fast lookup for listing a user's conversations (newest first)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_conversations_user_id
    ON conversations(user_id)
  `);

  console.log('✅ Conversations table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping conversations table...');
  await pool.query(`DROP TABLE IF EXISTS conversations CASCADE`);
  console.log('✅ Conversations table dropped');
}
