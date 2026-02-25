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
      
      -- Account status (admin/user controlled)
      is_active BOOLEAN DEFAULT true,
      is_verified BOOLEAN DEFAULT false,
      
      -- Online status (session controlled)
      is_online BOOLEAN DEFAULT false,
      last_seen_at TIMESTAMP WITH TIME ZONE,
      
      -- Timestamps
      last_login_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);

  // Rest of migration...
  console.log('✅ Users table created');
}

export async function down(pool: Pool): Promise<void> {
  // Same as before...
}