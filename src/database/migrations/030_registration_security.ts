import { Pool } from 'pg';

export const name = '030_registration_security';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 030: registration security (consent flags + email_verifications OTP table)...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Consent flags on the business users table (single boolean + single timestamp).
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_terms BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ NULL`);

    // Dedicated OTP table. NOT better-auth's generic verifications (off the better-auth internals).
    await client.query(`
      CREATE TABLE IF NOT EXISTS email_verifications (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email       TEXT NOT NULL,
        code_hash   TEXT NOT NULL,          -- sha256 hex of the 6-digit code; never the raw code
        attempts    INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at  TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    // Lookup index on user_id (primary access pattern: user -> active OTP).
    await client.query(`CREATE INDEX IF NOT EXISTS email_verifications_user_id_idx ON email_verifications (user_id)`);

    // Backfill: pre-existing accounts were established without the blocked-until-verified
    // flow, so treat them as verified to preserve access. Only rows that existed at
    // migration time are touched; new registrations after this migration default FALSE
    // and must complete /verify-email before login.
    await client.query(`UPDATE users SET is_verified = TRUE WHERE is_verified = FALSE AND created_at < now()`);

    await client.query('COMMIT');
    console.log('Migration 030: consent columns + email_verifications table created');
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
    await client.query(`DROP TABLE IF EXISTS email_verifications`);
    await client.query(`DROP INDEX IF EXISTS email_verifications_user_id_idx`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS accepted_terms`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS terms_accepted_at`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}