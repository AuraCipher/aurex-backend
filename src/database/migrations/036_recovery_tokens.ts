import { Pool } from 'pg';

export const name = '036_recovery_tokens';

/**
 * Self-service password recovery for `forced_password_reset` (H4/Chain 3).
 *
 * Migration 033 introduced `users.forced_password_reset` (set by impossible-travel
 * and the "wasn't me" alert) with NO self-service path — support had to manually
 * clear the flag. That left a real lockout: an attacker who KNOWS the victim
 * password can trigger the policy lock, and the legitimate owner has no recovery
 * path.
 *
 * `password_recovery_tokens` mirrors the `login_alert_tokens` shape 1:1 (migration
 * 033 C): only the sha256 hash of a random raw token is stored (raw token travels
 * exclusively inside an email to the account's verified inbox), the row is
 * single-use (consumed_at) and time-limited (expires_at), and it is CASCADE-bound
 * to users so deleting an account never leaves a dangling recovery link.
 *
 * The raw token is a 256-bit base64url string — email-inbox ownership is a
 * strictly higher bar than knowing the password, which is the attacker-vector
 * boundary this feature is built on. Consuming a token (POST /recover/consume)
 * resets the password AND clears forced_password_reset AND revokes ALL better-auth
 * sessions in ONE transaction. Admin/support can also clear the flag manually via
 * POST /admin/users/:id/unlock when the inbox is not viable.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 036: password recovery tokens (self-service unlock)...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS password_recovery_tokens (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash  TEXT NOT NULL UNIQUE,          -- sha256 hex of the raw token
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ NULL
      )
    `);
    // Lookup path is by user (opportunistic cleanup + "one outstanding link per
    // account") and by token_hash (resolve the raw token) — index both.
    await client.query(`
      CREATE INDEX IF NOT EXISTS password_recovery_user_idx
        ON password_recovery_tokens (user_id)
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS password_recovery_token_hash_idx
        ON password_recovery_tokens (token_hash)
    `);
    await client.query('COMMIT');
    console.log('Migration 036: password_recovery_tokens table created');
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
    await client.query('DROP TABLE IF EXISTS password_recovery_tokens');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
