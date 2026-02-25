import { Pool } from 'pg';

export const name = '003_create_passwords_table';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating passwords table...');
  
  await pool.query(`
    CREATE TABLE IF NOT EXISTS passwords (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      service_name VARCHAR(255) NOT NULL,
      username VARCHAR(255),
      encrypted_password TEXT NOT NULL,
      notes TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Index for user lookup
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_passwords_user_id ON passwords(user_id)
  `);

  // Index for searching services
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_passwords_service ON passwords(service_name)
  `);

  console.log('✅ Passwords table created with indexes');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping passwords table...');
  
  await pool.query(`DROP TABLE IF EXISTS passwords CASCADE`);
  
  console.log('✅ Passwords table dropped');
}