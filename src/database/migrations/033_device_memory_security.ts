import { Pool } from 'pg';

export const name = '033_device_memory_security';

/**
 * Device / location memory security (Phase: login device memory).
 *
 * Adds the tables that turn a raw password login into a multi-step, device-aware
 * gate:
 *
 *  A. `trusted_devices` — one row per (user, device_fingerprint). The fingerprint
 *     is a weak HTTP-header-entropy hash (see src/shared/device/deviceFingerprint.ts)
 *     that locates "the same browser on the same machine". A known/trusted row lets
 *     a recognized browser log in silently; a new/unknown fingerprint demands a
 *     step-up login OTP. `is_current` marks the device that minted the active
 *     session, and `last_*` are re-stamped from the issuing request on every login.
 *     Revocation keeps the row (trust_status='revoked') so impossible-travel history
 *     survives even after a device is untrusted.
 *
 *  B. `login_otps` — step-up OTPs keyed by a random `step_up_id` (uuid). The
 *     `code_hash` is the sha256 of the 6-digit code (raw code never stored), the
 *     row is single-use (consumed_at), attempt-limited and time-limited. Mirrors
 *     the email_verifications / registration_otps security 1:1.
 *
 *  C. `login_alert_tokens` — single-use random tokens for the "trust this device"
 *     link emailed on a new-device sign-in. Only the sha256 hash is stored; the raw
 *     token is POSTed/GET-emailed to the user and consumed exactly once.
 *
 *  D. `users.forced_password_reset` — set to TRUE when an impossible-travel login is
 *     detected in the same transaction as blocking it, so no future login (from any
 *     device or spoofed headers) bypasses the lock. There is deliberately NO
 *     self-service reset endpoint; support clears the flag on the user's behalf
 *     after resetting the password. loginUser gates on it and mints no session.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 033: device/location memory security tables...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // A. Trusted devices — one row per (user, device_fingerprint).
    await client.query(`
      CREATE TABLE IF NOT EXISTS trusted_devices (
        id                 SERIAL PRIMARY KEY,
        user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_fingerprint TEXT NOT NULL,
        first_seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_ip            TEXT NOT NULL,
        last_asn           TEXT,
        last_city          TEXT,
        last_country       TEXT,
        last_lat           DOUBLE PRECISION,
        last_lon           DOUBLE PRECISION,
        trust_status       TEXT NOT NULL DEFAULT 'trusted' CHECK (trust_status IN ('trusted','revoked')),
        is_current         BOOLEAN NOT NULL DEFAULT FALSE,
        UNIQUE (user_id, device_fingerprint)
      )
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS trusted_devices_user_id_idx ON trusted_devices (user_id)
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS trusted_devices_user_status_idx ON trusted_devices (user_id, trust_status)
    `);

    // B. Step-up login OTPs keyed by a random step_up_id.
    await client.query(`
      CREATE TABLE IF NOT EXISTS login_otps (
        id           SERIAL PRIMARY KEY,
        step_up_id   TEXT NOT NULL UNIQUE,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash    TEXT NOT NULL,
        attempts     INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at   TIMESTAMPTZ NOT NULL,
        consumed_at  TIMESTAMPTZ NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS login_otps_step_up_id_idx ON login_otps (step_up_id)
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS login_otps_user_id_idx ON login_otps (user_id)
    `);

    // C. Single-use alert "trust this device" tokens.
    await client.query(`
      CREATE TABLE IF NOT EXISTS login_alert_tokens (
        id                  SERIAL PRIMARY KEY,
        user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash          TEXT NOT NULL UNIQUE,
        device_fingerprint  TEXT NOT NULL,
        expires_at          TIMESTAMPTZ NOT NULL,
        consumed_at         TIMESTAMPTZ NULL,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS login_alert_tokens_token_hash_idx ON login_alert_tokens (token_hash)
    `);

    // D. Impossible-travel account lockdown flag.
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS forced_password_reset BOOLEAN NOT NULL DEFAULT FALSE
    `);

    await client.query('COMMIT');
    console.log('Migration 033: device memory security tables created');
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
    await client.query('DROP TABLE IF EXISTS trusted_devices');
    await client.query('DROP TABLE IF EXISTS login_otps');
    await client.query('DROP TABLE IF EXISTS login_alert_tokens');
    await client.query('ALTER TABLE users DROP COLUMN IF EXISTS forced_password_reset');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}