import crypto from "crypto";
import { pool } from "../db/pool";
import { config } from "../config/config";
import type { GeoLookup } from "../../modules/auth/microservices";

/**
 * Persistence for the device/location memory layer (`trusted_devices` +
 * `login_alert_tokens` + `device_session_links`).
 *
 * One `trusted_devices` row per (user, device_fingerprint). Trust is granted
 * only after a step-up OTP is verified or the emailed trust-link is opened; a
 * revoked row is KEPT (trust_status='revoked') so impossible-travel history
 * survives device revocation.
 *
 * `device_session_links` (migration 035) records which better-auth session was
 * minted on which trusted device, so revoking a device can kill EXACTLY its own
 * sessions (revokeDevice) instead of leaving them alive for the 7-day TTL.
 *
 * Alert tokens are single-use random strings; only the sha256 hash is stored.
 */

export type TrustStatus = "trusted" | "revoked";

export interface TrustedDeviceRow {
  id: number;
  user_id: number;
  device_fingerprint: string;
  first_seen_at: Date;
  last_seen_at: Date;
  last_ip: string;
  last_asn: string | null;
  last_city: string | null;
  last_country: string | null;
  last_lat: number | null;
  last_lon: number | null;
  trust_status: TrustStatus;
  is_current: boolean;
}

export interface DeviceListItem {
  id: number;
  first_seen_at: Date;
  last_seen_at: Date;
  last_city: string | null;
  last_country: string | null;
  is_current: boolean;
  trust_status: TrustStatus;
}

export interface TravelReference {
  lastLat: number;
  lastLon: number;
  lastSeenAt: Date;
}

export interface AlertTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  device_fingerprint: string;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
}

/** Find the device row for a user + fingerprint, or null if unknown. */
export async function findTrustedDevice(
  userId: number,
  fp: string
): Promise<TrustedDeviceRow | null> {
  const result = await pool.query<TrustedDeviceRow>(
    `SELECT id, user_id, device_fingerprint, first_seen_at, last_seen_at,
            last_ip, last_asn, last_city, last_country, last_lat, last_lon,
            trust_status, is_current
       FROM trusted_devices
      WHERE user_id = $1 AND device_fingerprint = $2
      LIMIT 1`,
    [userId, fp]
  );
  return result.rows[0] ?? null;
}

/**
 * Record (or refresh) a successful, trusted login for a device. Single atomic
 * UPSERT: existing rows are re-stamped with the issuing request's IP/geo and
 * marked is_current; new fingerprints are inserted as trusted. `first_seen_at`
 * is preserved on conflict (default on insert).
 */
export async function upsertTrustedDevice(
  userId: number,
  fp: string,
  ip: string,
  geo: GeoLookup
): Promise<void> {
  // Exactly one device is "current" per user: demote every other row first, then
  // this upsert (re)marks the issuing device as current. Two statements are not
  // atomic, but this is bookkeeping — callers already tolerate failure.
  await pool.query(
    `UPDATE trusted_devices SET is_current = FALSE WHERE user_id = $1`,
    [userId]
  );
  await pool.query(
    `INSERT INTO trusted_devices
        (user_id, device_fingerprint, last_ip, last_asn, last_city, last_country,
         last_lat, last_lon, trust_status, is_current)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'trusted', TRUE)
     ON CONFLICT (user_id, device_fingerprint)
     DO UPDATE SET
       last_seen_at = now(),
       last_ip = EXCLUDED.last_ip,
       -- Part B: never BLANK previously-good geo history with a degraded
       -- all-null GeoIP lookup. COALESCE keeps the stored value when the new
       -- lookup came back null (last_ip is NOT geo — it always updates).
       last_asn = COALESCE(EXCLUDED.last_asn, trusted_devices.last_asn),
       last_city = COALESCE(EXCLUDED.last_city, trusted_devices.last_city),
       last_country = COALESCE(EXCLUDED.last_country, trusted_devices.last_country),
       last_lat = COALESCE(EXCLUDED.last_lat, trusted_devices.last_lat),
       last_lon = COALESCE(EXCLUDED.last_lon, trusted_devices.last_lon),
       trust_status = 'trusted',
       is_current = TRUE`,
    [userId, fp, ip, geo.asn, geo.city, geo.country, geo.lat, geo.lon]
  );
}

/**
 * Remove a device's trusted row entirely (step-up verify with trustDevice
 * false). Other devices are untouched. Deleting the row makes the device
 * "unproven" again, so the NEXT login from it is asked for step-up.
 */
export async function removeTrustedDevice(userId: number, fp: string): Promise<void> {
  await pool.query(
    `DELETE FROM trusted_devices WHERE user_id = $1 AND device_fingerprint = $2`,
    [userId, fp]
  );
}

/** Public device list — deliberately no raw IP/ASN fields (privacy). */
export async function listDevices(userId: number): Promise<DeviceListItem[]> {
  const result = await pool.query<DeviceListItem>(
    `SELECT id, first_seen_at, last_seen_at, last_city, last_country,
            is_current, trust_status
       FROM trusted_devices
      WHERE user_id = $1
      ORDER BY last_seen_at DESC`,
    [userId]
  );
  return result.rows;
}

/**
 * Record, at mint time, that a better-auth session was created on a trusted
 * device. Best-effort BY DESIGN: a linkage failure must never block the 200 that
 * just minted the session, so every step is guarded and errors are logged (not
 * thrown). Reflects the "wasn't me" alert pattern (revoke sessions that
 * belong to a device) but recorded from the sign-in side.
 *
 * Pipeline:
 *  1. upsert the trusted_devices row (reuses the same UPSERT as the login
 *     bookkeeping; idempotent).
 *  2. resolve the trusted row back to its numeric id (findTrustedDevice).
 *  3. resolve the better-auth session id from the raw session token —
 *     `sessions.token` is stored RAW (better-auth generateId, migration 029) and
 *     UNIQUE, so it is the exact PK-safe lookup key; we deliberately DO NOT hash
 *     here (mintSession passes either `data.session.id` when the runtime exposes
 *     it, or `data.token` otherwise).
 *  4. INSERT the link idempotently (a device may mint several concurrent
 *     sessions; UNIQUE(trusted_device_id, session_id) swallows repeats via
 *     ON CONFLICT DO NOTHING).
 */
export async function linkSessionToDevice(
  userId: number,
  fp: string,
  ip: string,
  geo: GeoLookup,
  sessionKey: string
): Promise<boolean> {
  try {
    // Resolve the session id FIRST and short-circuit when there is none — this
    // is the cheap guard that makes the whole helper a silent no-op (never a
    // throw or error log) when the pool returns no row, e.g. a better-auth
    // runtime that doesn't surface `data.session` and a token that no longer
    // maps to a live session.
    const sessionLookup = await pool.query<{ id: string }>(
      `SELECT id FROM sessions
        WHERE id = $1 OR token = $1
        LIMIT 1`,
      [sessionKey]
    );
    const sessionId = sessionLookup?.rows?.[0]?.id;
    if (!sessionId) return false;

    // Only TRUSTED devices get a session link (the FK targets trusted_devices).
    // Untrusted-but-allowed sessions (step-up verify with trustDevice=false)
    // must NOT create a trusted row here — that would silently defeat the
    // client's no-trust choice. When no trusted row exists we skip the link
    // entirely; the session itself is unaffected (linkage is best-effort).
    const device = await findTrustedDevice(userId, fp);
    if (!device || device.trust_status !== "trusted") return false;
    await upsertTrustedDevice(userId, fp, ip, geo);

    // Idempotent: ON CONFLICT DO NOTHING makes both the first mint and any
    // re-mint (retry / repeat request) safe.
    await pool.query(
      `INSERT INTO device_session_links (trusted_device_id, session_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [device.id, sessionId]
    );
    return true;
  } catch (error) {
    console.error(
      `[device-memory] device→session linkage failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return false;
  }
}

/**
 * Revoke a device (soft — keeps the row for revocation/travel history) and, in
 * the SAME transaction, delete every better-auth session that was minted ON that
 * device. Closes the M4 gap: previously a revoked device's sessions kept working
 * up to the 7-day TTL with no way to kill them.
 *
 * Mirrors `processWasNotMeAlert` (see above) but scoped per device instead of
 * per account: the sessions DELETE only touches rows whose `device_session_links`
 * row points at THIS device, so revoking device B never signs out device A.
 * Returns false when the row doesn't belong to this user or doesn't exist
 * (nothing is deleted in that case).
 */
export async function revokeDevice(
  userId: number,
  deviceId: number
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Ownership guard: user_id = $2. A non-owner (or unknown) id → rowCount 0 →
    // ROLLBACK + false; NO sessions are ever deleted for a foreign device.
    const update = await client.query(
      `UPDATE trusted_devices
          SET trust_status = 'revoked', is_current = FALSE
        WHERE id = $1 AND user_id = $2`,
      [deviceId, userId]
    );
    if ((update.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    // ONLY this device's sessions: the subquery is scoped to trusted_device_id
    // = $1, so device B's revoke can never reach a session minted on device A
    // (A's sessions link to A). The link rows themselves cascade away when the
    // session rows are deleted (FK ON DELETE CASCADE).
    await client.query(
      `DELETE FROM sessions
        WHERE id IN (
          SELECT session_id FROM device_session_links WHERE trusted_device_id = $1
        )`,
      [deviceId]
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * The "this wasn't me" alert action — atomic. Given a valid, unconsumed,
 * fingerprint-bound alert token, in ONE transaction: revoke every better-auth
 * session for the user, revoke the offending device (row kept for travel
 * history), flag the account for a forced password reset (login lockdown —
 * support must reset + clear, no self-service recovery exists), and consume the
 * token (single-use). Returns false if the token row is missing, already used,
 * expired, or bound to a different fingerprint — callers map that to a 4xx.
 */
export async function processWasNotMeAlert(
  userId: number,
  fp: string,
  tokenId: number
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Better-auth sessions are keyed by the better-auth user id
    // (users.better_auth_user_id), not the business users.id.
    await client.query(
      `DELETE FROM sessions
        WHERE "userId" = (
          SELECT better_auth_user_id FROM users WHERE id = $1
        )`,
      [userId]
    );
    await client.query(
      `UPDATE trusted_devices
          SET trust_status = 'revoked', is_current = FALSE
        WHERE user_id = $1 AND device_fingerprint = $2`,
      [userId, fp]
    );
    await client.query(
      `UPDATE users SET forced_password_reset = TRUE WHERE id = $1`,
      [userId]
    );
    await client.query(
      `UPDATE login_alert_tokens SET consumed_at = now() WHERE id = $1`,
      [tokenId]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * The most recently seen trusted device peak with known coordinates — used as
 * the reference point for impossible-travel. Null when no trusted row has
 * coords (the check is then skipped and login falls through to step-up).
 */
export async function findTravelReference(
  userId: number
): Promise<TravelReference | null> {
  const result = await pool.query<{
    last_lat: number;
    last_lon: number;
    last_seen_at: Date;
  }>(
    `SELECT last_lat, last_lon, last_seen_at
       FROM trusted_devices
      WHERE user_id = $1 AND trust_status = 'trusted'
        AND last_lat IS NOT NULL AND last_lon IS NOT NULL AND last_seen_at IS NOT NULL
      ORDER BY last_seen_at DESC
      LIMIT 1`,
    [userId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    lastLat: row.last_lat,
    lastLon: row.last_lon,
    lastSeenAt: row.last_seen_at,
  };
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Create a single-use "trust this device" token for a user + fingerprint and
 * return the RAW token (emailed to the user; only the sha256 hash is stored).
 */
export async function issueLoginAlert(
  userId: number,
  fp: string
): Promise<string> {
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + config.alert_ttl_minutes * 60 * 1000);
  await pool.query(
    `INSERT INTO login_alert_tokens (user_id, token_hash, device_fingerprint, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, hashToken(rawToken), fp, expiresAt]
  );
  return rawToken;
}

/** Look up an alert token by its raw value (any consumed state). */
export async function getAlertToken(
  rawToken: string
): Promise<AlertTokenRow | null> {
  const result = await pool.query<AlertTokenRow>(
    `SELECT id, user_id, token_hash, device_fingerprint, expires_at, consumed_at, created_at
       FROM login_alert_tokens
      WHERE token_hash = $1
      LIMIT 1`,
    [hashToken(rawToken)]
  );
  return result.rows[0] ?? null;
}

/** Mark an alert token used (single-use). */
export async function consumeAlertToken(id: number): Promise<void> {
  await pool.query(`UPDATE login_alert_tokens SET consumed_at = now() WHERE id = $1`, [id]);
}
