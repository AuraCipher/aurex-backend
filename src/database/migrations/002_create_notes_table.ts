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
      tags TEXT[] DEFAULT '{}',
      is_pinned BOOLEAN DEFAULT false,
      deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Fast lookup by owner
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_notes_user_id ON notes(user_id)
  `);

  // Partial index: only non-deleted notes, used by most queries
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_notes_active ON notes(user_id) WHERE deleted_at IS NULL
  `);

  // Full-text search on title and content for the search endpoint
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_notes_search ON notes USING gin(
      to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, ''))
    )
  `);

  console.log('✅ Notes table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping notes table...');

  await pool.query(`DROP TABLE IF EXISTS notes CASCADE`);

  console.log('✅ Notes table dropped');
}
