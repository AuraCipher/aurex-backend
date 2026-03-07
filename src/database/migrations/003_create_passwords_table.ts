import { Pool } from 'pg';

export const name = '003_create_passwords_table';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating passwords table...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS passwords (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      site_name VARCHAR(255) NOT NULL,
      username VARCHAR(255),
      encrypted_password TEXT NOT NULL,
      site_url VARCHAR(2048),
      notes TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Fast lookup by owner
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_passwords_user_id ON passwords(user_id)
  `);

  // Search by site name within a user's vault
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_passwords_site_name ON passwords(user_id, site_name)
  `);

  console.log('✅ Passwords table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping passwords table...');

  await pool.query(`DROP TABLE IF EXISTS passwords CASCADE`);

  console.log('✅ Passwords table dropped');
}
