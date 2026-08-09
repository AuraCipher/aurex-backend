import { Pool } from 'pg';

export const name = '039_phase_d_risk_scoring';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 039: Phase D risk scoring tables and columns...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── 1. registration_sessions: capture device fingerprint and IP at step 1 ──
    await client.query(`
      ALTER TABLE registration_sessions
        ADD COLUMN IF NOT EXISTS device_fingerprint TEXT,
        ADD COLUMN IF NOT EXISTS registration_ip     TEXT
    `);

    // ── 2. users: manual-review flag and registration fingerprint ──────────────
    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS pending_review           BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS registration_fingerprint TEXT
    `);

    // Partial index for the admin "flagged users" query.
    await client.query(`
      CREATE INDEX IF NOT EXISTS users_pending_review_idx
        ON users (pending_review)
        WHERE pending_review = TRUE
    `);

    // ── 3. device_registrations: one row per finalized account per fingerprint ─
    await client.query(`
      CREATE TABLE IF NOT EXISTS device_registrations (
        id                SERIAL PRIMARY KEY,
        device_fingerprint TEXT NOT NULL,
        user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        registered_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        ip                TEXT
      )
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS device_registrations_fingerprint_idx
        ON device_registrations (device_fingerprint)
    `);

    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS device_registrations_user_unique_idx
        ON device_registrations (user_id)
    `);

    // ── 4. login_risk_events: audit log for Medium and High risk login attempts ─
    await client.query(`
      CREATE TABLE IF NOT EXISTS login_risk_events (
        id                BIGSERIAL PRIMARY KEY,
        user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        device_fingerprint TEXT,
        ip                TEXT,
        score             INTEGER NOT NULL,
        tier              TEXT NOT NULL CHECK (tier IN ('low', 'medium', 'high')),
        reasons           TEXT[] NOT NULL DEFAULT '{}',
        vpn_detected      BOOLEAN NOT NULL DEFAULT FALSE,
        device_known      BOOLEAN NOT NULL DEFAULT FALSE,
        location_new      BOOLEAN NOT NULL DEFAULT FALSE,
        travel_severity   TEXT CHECK (travel_severity IN ('none', 'moderate', 'high'))
      )
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS login_risk_events_user_idx
        ON login_risk_events (user_id, created_at DESC)
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS login_risk_events_tier_idx
        ON login_risk_events (tier, created_at DESC)
    `);

    await client.query('COMMIT');
    console.log('Migration 039: Phase D tables and columns applied successfully');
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
    await client.query(`DROP TABLE IF EXISTS login_risk_events`);
    await client.query(`DROP TABLE IF EXISTS device_registrations`);
    await client.query(`DROP INDEX IF EXISTS users_pending_review_idx`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS pending_review`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS registration_fingerprint`);
    await client.query(`ALTER TABLE registration_sessions DROP COLUMN IF EXISTS device_fingerprint`);
    await client.query(`ALTER TABLE registration_sessions DROP COLUMN IF EXISTS registration_ip`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
