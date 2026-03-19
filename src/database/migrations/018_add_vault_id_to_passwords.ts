import { Pool } from 'pg';

export const name = '018_add_vault_id_to_passwords';

export async function up(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE passwords
    ADD COLUMN IF NOT EXISTS vault_id INTEGER REFERENCES vaults(id) ON DELETE SET NULL
  `);
  console.log('✅ Migration 018 complete: vault_id added to passwords');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`ALTER TABLE passwords DROP COLUMN IF EXISTS vault_id`);
}
