import { Pool } from 'pg';

export const name = '005_create_messages';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating messages table...');

  // Stores every message in a conversation. role distinguishes who sent it:
  // 'user' = Hasan, 'assistant' = Aurex, 'system' = internal prompts.
  // tool_used tracks which Aurex tool was invoked for that response (if any).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      tool_used VARCHAR(100),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Composite index: fetching conversation history in chronological order
  // is the most common query — this index covers it without a separate sort
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
    ON messages(conversation_id, created_at)
  `);

  // Fast lookup for all messages by a specific user (analytics, memory extraction)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_messages_user_id
    ON messages(user_id)
  `);

  console.log('✅ Messages table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping messages table...');
  await pool.query(`DROP TABLE IF EXISTS messages CASCADE`);
  console.log('✅ Messages table dropped');
}
