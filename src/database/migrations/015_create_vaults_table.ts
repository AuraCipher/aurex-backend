import { Pool } from 'pg';

export const name = '015_create_vaults_table';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vaults (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      description TEXT,
      master_username VARCHAR(255),
      master_password_hash VARCHAR(255),
      color VARCHAR(20) DEFAULT '#6C63FF',
      icon VARCHAR(50) DEFAULT 'lock',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_vaults_user_id ON vaults(user_id)`);
  console.log('✅ Migration 015 complete: vaults table created');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`DROP TABLE IF EXISTS vaults`);
}
