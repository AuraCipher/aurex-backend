import { Pool } from 'pg';

export const name = '022_add_is_admin_to_users';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT false
  `);
  console.log('✅ Migration 022 complete');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE users DROP COLUMN IF EXISTS is_admin`);
}
