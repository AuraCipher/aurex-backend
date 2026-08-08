import crypto from "crypto";
import type { PoolClient } from "pg";
import { pool } from "../../../shared/db/pool";
import { config } from "../../../shared/config/config";

/**
 * Persistence for self-service password recovery (`password_recovery_tokens`,
 * migration 036).
 *
 * Mirrors the `login_alert_tokens` security shape 1:1 (shared/device/
 * trustedDeviceService.ts): only the sha256 hex of a random raw token is stored
 * — the raw 256-bit token travels exclusively inside an email to the account's
 * VERIFIED inbox. Email-inbox ownership is a strictly higher bar than knowing
 * the password, which is the attacker-vector boundary this feature is built on.
 * Rows are single-use (consumed_at) and time-limited (expires_at).
 *
 * Exactly ONE outstanding recovery link is allowed per account: issuing a new
 * token DELETES all prior rows for the user, so re-requesting invalidates an
 * in-flight (expired/used/pending) link rather than piling up dead rows.
 */

export interface RecoveryTokenRow {
  id: number;
  user_id: number;
  token_hash: string;
  created_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Issue a one-time recovery token for `userId` and return the RAW token (to be
 * emailed). Only the sha256 hash is persisted. TTL comes from
 * `config.recovery_ttl_minutes` read at CALL time (never module scope), so the
 * partially-mocked `config` in the existing integration import tests stays green.
 */
export async function requestRecoveryToken(userId: number): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + config.recovery_ttl_minutes * 60 * 1000);

  // Opportunistic cleanup: exactly ONE outstanding recovery link per account.
  // (A re-request invalidating the victim's in-flight link is a DoS reduction,
  // never a takeover — the raw token only ever travels to the victim's inbox.)
  await pool.query(`DELETE FROM password_recovery_tokens WHERE user_id = $1`, [userId]);

  await pool.query(
    `INSERT INTO password_recovery_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, hashToken(rawToken), expiresAt]
  );
  return rawToken;
}

/**
 * Look up a recovery token by its RAW value (any consumed/expired state — the
 * caller decides how to map the row). Lookup by sha256(raw): the raw token is
 * never stored or compared directly.
 */
export async function getRecoveryToken(
  rawToken: string
): Promise<RecoveryTokenRow | null> {
  const result = await pool.query<RecoveryTokenRow>(
    `SELECT id, user_id, token_hash, created_at, expires_at, consumed_at
       FROM password_recovery_tokens
      WHERE token_hash = $1
      LIMIT 1`,
    [hashToken(rawToken)]
  );
  return result.rows[0] ?? null;
}

/**
 * Compare-and-swap single-use claim, executed INSIDE the consume transaction.
 * Only an unconsumed row can flip to consumed; a zero rowCount means another
 * concurrent request already consumed it (TOCTOU guard), so the single-use
 * contract is enforced atomically by the UPDATE itself, not by a pre-check.
 */
export async function consumeRecoveryToken(
  client: PoolClient,
  tokenId: number
): Promise<boolean> {
  const result = await client.query(
    `UPDATE password_recovery_tokens SET consumed_at = now()
      WHERE id = $1 AND consumed_at IS NULL`,
    [tokenId]
  );
  return (result.rowCount ?? 0) > 0;
}