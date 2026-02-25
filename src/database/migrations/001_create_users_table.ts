import { Pool } from 'pg';

export const name = '001_create_users_table';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Creating users table...');
  
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(100) NOT NULL,
      last_name VARCHAR(100) NOT NULL,
      username VARCHAR(50) UNIQUE NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      date_of_birth DATE,
      is_active BOOLEAN DEFAULT true,
      is_verified BOOLEAN DEFAULT false,
      last_login_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Create indexes
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)
  `);
  
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)
  `);

  // Create updated_at trigger
  await pool.query(`
    CREATE OR REPLACE FUNCTION update_updated_at_column()
    RETURNS TRIGGER AS $$
    BEGIN
       NEW.updated_at = NOW();
       RETURN NEW;
    END;
    $$ language 'plpgsql'
  `);

  await pool.query(`
    DROP TRIGGER IF EXISTS update_users_updated_at ON users
  `);

  await pool.query(`
    CREATE TRIGGER update_users_updated_at 
    BEFORE UPDATE ON users 
    FOR EACH ROW 
    EXECUTE FUNCTION update_updated_at_column()
  `);

  console.log('✅ Users table created with indexes and triggers');
}

export async function down(pool: Pool): Promise<void> {
  console.log('⏪ Dropping users table...');
  
  await pool.query(`DROP TRIGGER IF EXISTS update_users_updated_at ON users`);
  await pool.query(`DROP FUNCTION IF EXISTS update_updated_at_column()`);
  await pool.query(`DROP TABLE IF EXISTS users CASCADE`);
  
  console.log('✅ Users table dropped');
}