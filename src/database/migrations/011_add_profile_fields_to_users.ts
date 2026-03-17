import { Pool } from "pg";

export const name = "011_add_profile_fields_to_users";

export async function up(client: Pool) {
  await client.query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS first_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS last_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS date_of_birth DATE,
    ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20);
  `);
}
