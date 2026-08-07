import { Pool } from 'pg';

export const name = '034_device_fp';

/**
 * Bind step-up login OTPs to the fingerprint of the device that ISSUED them.
 *
 * A step-up OTP is minted on /login when an unknown device arrives (the issuance
 * fingerprint) and then verified on /login/step-up/verify. Previously the verify
 * request recomputed the fingerprint from ITS OWN headers, so an attacker who
 * held a valid `step_up_id` + `code` could submit different headers and mint a
 * `trusted_devices` row for a fingerprint of their choosing (the M2 hole).
 *
 * Adding a nullable `device_fingerprint` column lets verifyLoginStepUp compare
 * the verify-request fingerprint against the issuance fingerprint and reject a
 * mismatch (403 step_up_device_mismatch) WITHOUT consuming the row. Nullable for
 * backwards compatibility with any legacy rows minted before this migration.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 034: bind step-up OTP to issuance device fingerprint...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      ALTER TABLE login_otps
        ADD COLUMN IF NOT EXISTS device_fingerprint TEXT
    `);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function down(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`ALTER TABLE login_otps DROP COLUMN IF EXISTS device_fingerprint`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}