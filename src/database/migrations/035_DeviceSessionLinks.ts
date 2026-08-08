import { Pool } from 'pg';

export const name = '035_device_session_links';

/**
 * Close the M4 device-revocation gap: a better-auth session minted on a trusted
 * device kept working up to its 7-day TTL even after the owner revoked that
 * device — DELETE /devices/:id only soft-revoked the `trusted_devices` row
 * (trust_status='revoked') because there was no record of WHICH sessions belonged
 * to WHICH device.
 *
 * `device_session_links` is a JOIN table (a device can hold MANY concurrent
 * sessions, and one session belongs to exactly one device), recorded at mint time
 * by `linkSessionToDevice` (shared/device/trustedDeviceService.ts). It lets
 * `revokeDevice` delete ONLY the sessions linked to the revoked device, leaving
 * every other device's sessions untouched — mirroring the "wasn't me" alert
 * transaction (processWasNotMeAlert) but scoped to a single device instead of the
 * whole account.
 *
 * Both FKs cascade:
 *  - trusted_device_id → trusted_devices(id) ON DELETE CASCADE: a revoked device
 *    row is KEPT (soft revoke), so links survive revocation by design.
 *  - session_id → sessions(id) ON DELETE CASCADE: when a better-auth session is
 *    deleted for ANY reason (sign-out, TTL expiry, processWasNotMeAlert's
 *    user-wide DELETE), its link rows vanish automatically — no dangling rows and
 *    no orphaned FK.
 */
export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 035: device → session links (M4 revoke actually kills sessions)...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS device_session_links (
        id                 SERIAL PRIMARY KEY,
        trusted_device_id  INTEGER NOT NULL REFERENCES trusted_devices(id) ON DELETE CASCADE,
        session_id         TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (trusted_device_id, session_id)
      )
    `);
    // Revoke lookup: DELETE FROM sessions ... WHERE id IN (SELECT session_id
    // FROM device_session_links WHERE trusted_device_id = $1).
    await client.query(`
      CREATE INDEX IF NOT EXISTS device_session_links_device_idx
        ON device_session_links (trusted_device_id)
    `);
    await client.query('COMMIT');
    console.log('Migration 035: device_session_links table created');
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
    await client.query('DROP TABLE IF EXISTS device_session_links');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
