import { Pool } from 'pg';

export const name = '037_admin_step_ups';

/**
 * Admin 2FA step-up markers (L9).
 *
 * Admin login is a NORMAL better-auth JWT (is_admin is a plain users flag), so
 * a stolen admin token currently grants full admin access with NO second
 * factor. `admin_step_ups` closes that gap by binding a completed email-OTP
 * step-up (reusing the login step-up OTP service) to the CURRENT better-auth
 * session id.
 *
 * Lifetime model:
 *  - `session_id` FK -> sessions(id) ON DELETE CASCADE: the marker lives as
 *    long as the session does — deleting/revoking the session deletes the
 *    marker, so the step-up cannot outlive the JWT it was bound to.
 *  - `user_id` FK -> users(id) ON DELETE CASCADE: deleting an account reaps
 *    its markers.
 *  - `expires_at` (now() + ADMIN_STEP_UP_TTL_MINUTES, default 30) bounds how
 *    long a completed step-up stays valid on a live session: an idle admin tab
 *    must re-verify after the TTL instead of holding a permanently-open door.
 *  - UNIQUE(session_id) is the lookup key AND the upsert conflict target: a
 *    re-verify on the same session refreshes the marker, never duplicates it.
 *
 * A stolen JWT WITHOUT a step-up marker (or past its expiry) hits 403
 * `admin_step_up_required` on every admin data route.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 037: admin step-up markers...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS admin_step_ups (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        session_id  TEXT    NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL,
        UNIQUE(session_id)
      )
    `);
    await client.query('COMMIT');
    console.log('Migration 037: admin_step_ups table created');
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
    await client.query('DROP TABLE IF EXISTS admin_step_ups');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}