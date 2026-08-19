import { Pool } from 'pg';

export const name = '041_user_activity_log';

export async function up(pool: Pool): Promise<void> {
  console.log('📋 Migration 041: user_activity_log audit table...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // user_id is NULLABLE so pre-auth events (failed logins on unknown
    // accounts, OTP requests, blocked IPs) can be recorded without a FK hit.
    // metadata is jsonb — the ONE deliberate jsonb in the codebase (owner
    // spec) — for arbitrary key/value event detail that does not deserve a
    // typed column. user_visible is a fail-closed flag defaulting FALSE: only
    // event types in USER_VISIBLE_EVENT_TYPES surface to the user security
    // screen; everything else stays admin-only.
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_activity_log (
        id           BIGSERIAL PRIMARY KEY,
        user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
        event_type   TEXT NOT NULL,
        category     TEXT NOT NULL CHECK (category IN ('registration', 'login', 'device', 'recovery', 'security', 'otp')),
        outcome      TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'blocked', 'attempt')),
        ip_address   TEXT,
        device_id    TEXT,
        geo_city     TEXT,
        geo_country  TEXT,
        risk_score   NUMERIC,
        metadata     JSONB NOT NULL DEFAULT '{}',
        user_visible BOOLEAN NOT NULL DEFAULT FALSE,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS user_activity_log_created_at_idx
        ON user_activity_log (created_at DESC)
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS user_activity_log_user_id_idx
        ON user_activity_log (user_id, user_visible, created_at DESC)
    `);

    await client.query('COMMIT');
    console.log('Migration 041: user_activity_log applied successfully');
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
    await client.query(`DROP TABLE IF EXISTS user_activity_log`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
