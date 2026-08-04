import { Pool } from 'pg';

export const name = '031_registration_sessions';

/**
 * Phase B: 7-step registration.
 *
 * Adds:
 *  - users.is_phone_verified (phone_number already exists from 011)
 *  - registration_sessions: partial state collected across the 7 steps. The
 *    permanent users/betterusers row does NOT exist until step 7 finalize; this
 *    record holds what was collected so far (email, name, DOB, password_hash,
 *    phone, consent) tied to a registration_session_id, with a sliding expiry.
 *  - registration_otps: session-keyed OTPs for BOTH channels (email + phone).
 *    Phase A's email_verifications (030) stays keyed by user_id for
 *    post-registration workflows; registration OTPs MUST be keyed by the session
 *    because no user row exists until finalize.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 031: registration sessions (7-step flow) + session-keyed OTPs...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Phone verification state for the business users table (phone_number added in 011).
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS registration_sessions (
        id                TEXT PRIMARY KEY NOT NULL,
        email             TEXT NOT NULL,
        email_verified    BOOLEAN NOT NULL DEFAULT FALSE,
        first_name        TEXT,
        last_name         TEXT,
        username          TEXT,
        date_of_birth     DATE,
        password_hash     TEXT,
        phone_number      TEXT,
        phone_verified    BOOLEAN NOT NULL DEFAULT FALSE,
        accepted_terms    BOOLEAN NOT NULL DEFAULT FALSE,
        terms_accepted_at TIMESTAMPTZ NULL,
        current_step      INTEGER NOT NULL DEFAULT 2,
        status            TEXT NOT NULL DEFAULT 'active',
        expires_at        TIMESTAMPTZ NOT NULL,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS registration_sessions_email_idx ON registration_sessions (email)`);
    await client.query(`CREATE INDEX IF NOT EXISTS registration_sessions_status_idx ON registration_sessions (status)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS registration_otps (
        id           SERIAL PRIMARY KEY,
        session_id   TEXT NOT NULL REFERENCES registration_sessions(id) ON DELETE CASCADE,
        channel      TEXT NOT NULL CHECK (channel IN ('email','phone')),
        contact      TEXT NOT NULL,
        code_hash    TEXT NOT NULL,
        attempts     INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at   TIMESTAMPTZ NOT NULL,
        consumed_at  TIMESTAMPTZ NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS registration_otps_session_channel_idx ON registration_otps (session_id, channel)`);

    await client.query('COMMIT');
    console.log('Migration 031: registration_sessions + registration_otps created; users.is_phone_verified added');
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
    await client.query(`DROP INDEX IF EXISTS registration_otps_session_channel_idx`);
    await client.query(`DROP INDEX IF EXISTS registration_sessions_status_idx`);
    await client.query(`DROP INDEX IF EXISTS registration_sessions_email_idx`);
    await client.query(`DROP TABLE IF EXISTS registration_otps`);
    await client.query(`DROP TABLE IF EXISTS registration_sessions`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS is_phone_verified`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}