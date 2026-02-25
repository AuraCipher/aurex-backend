import { Pool } from 'pg';

export const name = '002_create_notes_table';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating notes table...');
  
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      content TEXT,
      tags TEXT[],
      is_archived BOOLEAN DEFAULT false,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Index for fast user lookup
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_notes_user_id ON notes(user_id)
  `);

  // Index for searching notes
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_notes_title ON notes(title)
  `);

  console.log('✅ Notes table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping notes table...');
  
  await pool.query(`DROP TABLE IF EXISTS notes CASCADE`);
  
  console.log('✅ Notes table dropped');
}