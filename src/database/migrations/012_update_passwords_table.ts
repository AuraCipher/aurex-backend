import { Pool } from "pg";

export const name = "012_update_passwords_table";

export async function up(client: Pool) {
  await client.query(`
    ALTER TABLE passwords
    ADD COLUMN IF NOT EXISTS vault_username VARCHAR(255),
    ADD COLUMN IF NOT EXISTS vault_email VARCHAR(255),
    ADD COLUMN IF NOT EXISTS folder VARCHAR(255) DEFAULT 'Uncategorized',
    ADD COLUMN IF NOT EXISTS category VARCHAR(255) DEFAULT 'Login',
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS site_url VARCHAR(255),
    ADD COLUMN IF NOT EXISTS confirm_password_hash VARCHAR(255);
  `);
}