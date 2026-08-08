import { Pool } from 'pg';

export const name = '038_username_case_insensitive_unique';

/**
 * Case-insensitive username uniqueness.
 *
 * `users.username VARCHAR(50) UNIQUE` (migration 001) is backed by a plain
 * btree index (`users_username_key`), which compares byte-for-byte. That let
 * `JohnDoe` and `johndoe` coexist as two DIFFERENT accounts — an impersonation
 * and support-confusion vector, since every human (and every login form) treats
 * them as the same name.
 *
 * A functional UNIQUE index on `LOWER(username)` closes it at the database
 * level, so the guarantee holds even if an application-level pre-check is ever
 * bypassed or races. The original `users_username_key` is deliberately KEPT: it
 * still serves exact-match lookups and costs nothing next to the new index.
 *
 * FAIL-LOUD: if the target database already contains two usernames that differ
 * only in case, CREATE UNIQUE INDEX aborts this migration. That is the correct
 * behaviour — collapsing two real accounts into one is a data-ownership
 * decision a migration must never make silently. Resolve the collision by
 * renaming one account, then re-run.
 *
 * `registration_sessions.username` (the in-progress reservation checked at
 * step 3) also gets a NON-unique functional index: the reservation lookup is now
 * `LOWER(username) = LOWER($1)`, and without a matching functional index that
 * query degrades to a sequential scan. It is intentionally NOT unique —
 * abandoned/expired sessions legitimately retain a username that a later
 * session may claim; exclusivity between concurrent ACTIVE sessions is enforced
 * by the application query (`status = 'active'`).
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 038: case-insensitive username uniqueness...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_key
        ON users (LOWER(username))
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS registration_sessions_username_lower_idx
        ON registration_sessions (LOWER(username))
    `);

    await client.query('COMMIT');
    console.log('Migration 038: users_username_lower_key + registration_sessions_username_lower_idx created');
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
    await client.query(`DROP INDEX IF EXISTS registration_sessions_username_lower_idx`);
    await client.query(`DROP INDEX IF EXISTS users_username_lower_key`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
