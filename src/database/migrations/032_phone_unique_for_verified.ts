import { Pool } from 'pg';

export const name = '032_phone_unique_for_verified';

/**
 * Partial unique index on users.phone_number for VERIFIED accounts only.
 *
 * Closes the app-level duplicate-phone race in the Phase B registration flow.
 * `registrationSessionService.savePhone` checks `WHERE phone_number = $1 AND
 * phone_number IS NOT NULL AND is_verified = TRUE` before a phone can be claimed,
 * but two concurrent finalize calls (two different sessions) could both pass that
 * check before either commits a `users` row. This index enforces the SAME scope
 * at the database level so the second conflicting insert fails with a 23505.
 *
 * The index deliberately matches savePhone's condition exactly:
 *   - rows with NULL phone_number are excluded (multiple users without a phone
 *     must not conflict)
 *   - rows that are NOT verified (is_verified = FALSE) are excluded — the app
 *     intentionally lets unverified accounts share a phone temporarily
 * Only rows that are both non-null AND verified are unique. Existing email/
 * username uniqueness is enforced by full UNIQUE constraints (users_email_key,
 * users_username_key); this is the partial analog for phone.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 032: partial unique index on users.phone_number (verified accounts)...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS users_phone_number_verified_unique
        ON users (phone_number)
        WHERE phone_number IS NOT NULL AND is_verified = TRUE
    `);
    await client.query('COMMIT');
    console.log('Migration 032: partial unique index on verified phone numbers created');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function down(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DROP INDEX IF EXISTS users_phone_number_verified_unique`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}