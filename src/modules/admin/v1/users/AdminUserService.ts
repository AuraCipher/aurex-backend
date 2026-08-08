import { pool } from "../../../../shared/db/pool";
import bcrypt from "bcryptjs";

export interface UnlockUserOptions {
  /** When provided, ALSO rotate both password stores (a true "support reset"). */
  new_password?: string;
  /**
   * Kill every better-auth session (the processWasNotMeAlert delete). Defaults
   * to TRUE: clearing the flag alone would re-arm the attacker's live sessions.
   */
  revoke_sessions?: boolean;
}

/**
 * Manual support unlock for a security-locked account (self-service recovery is
 * email-based; this is the "email not viable" path). One transaction:
 *  1. always `UPDATE users SET forced_password_reset = FALSE` (guard: rowCount 0
 *     → user missing → ROLLBACK + false);
 *  2. optionnally rotates BOTH password stores (users.password_hash +
 *     betteraccounts."password", the change-password pair);
 *  3. optionnally revokes ALL better-auth sessions (default true).
 * Returns false (nothing persisted) when the user does not exist.
 */
export const unlockUser = async (
  userId: number,
  opts: UnlockUserOptions = {}
): Promise<boolean> => {
  const newHash = opts.new_password ? await bcrypt.hash(opts.new_password, 12) : null;
  const revokeSessions = opts.revoke_sessions !== false;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const update = await client.query(
      `UPDATE users SET forced_password_reset = FALSE, updated_at = NOW() WHERE id = $1`,
      [userId]
    );
    if ((update.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    if (newHash) {
      // A "support reset" must rotate BOTH stores (the login gate bcrypt-checks
      // users.password_hash FIRST, then better-auth verifies the credential), or
      // the owner would still be locked out by the old hash.
      await client.query(
        `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
        [newHash, userId]
      );
      await client.query(
        `UPDATE betteraccounts
            SET "password" = $1
          WHERE "providerId" = 'credential'
            AND "userId" = (SELECT better_auth_user_id FROM users WHERE id = $2)`,
        [newHash, userId]
      );
    }

    if (revokeSessions) {
      await client.query(
        `DELETE FROM sessions
          WHERE "userId" = (SELECT better_auth_user_id FROM users WHERE id = $1)`,
        [userId]
      );
    }

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

// L4 hardening: explicit column list (never SELECT *) so credential-bearing
// columns stay OUT of admin responses. Deliberately EXCLUDES password_hash,
// voice_passphrase, voice_passphrase_text, voice_embedding_bytes,
// voice_calibration_embedding_bytes, better_auth_user_id (plus the non-keep
// date_of_birth / is_online) — an admin export must never surface secrets.
const ADMIN_USER_EXPORT_COLUMNS = `
  SELECT id, username, email, first_name, last_name, is_verified, is_phone_verified,
         phone_number, is_admin, is_active, created_at, updated_at,
         voice_lock_enabled, voice_registered, forced_password_reset,
         last_seen_at, last_login_at, first_login_completed
  FROM users
`;

export const getAllUsersData = async (limit: number = 500) => {
  const query = `${ADMIN_USER_EXPORT_COLUMNS} ORDER BY created_at DESC LIMIT $1`;
  const { rows } = await pool.query(query, [limit]);
  return rows;
};

export const getUsers = async (page: number = 1, limit: number = 10, search: string = "") => {
  const offset = (page - 1) * limit;
  const searchTerm = `%${search}%`;

  const query = `
    SELECT id, first_name, last_name, email, is_admin, is_active, created_at, last_login_at
    FROM users
    WHERE email ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1
    ORDER BY created_at DESC
    LIMIT $2 OFFSET $3
  `;

  const countQuery = `
    SELECT COUNT(*) FROM users
    WHERE email ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1
  `;

  const { rows } = await pool.query(query, [searchTerm, limit, offset]);
  const totalCount = await pool.query(countQuery, [searchTerm]);

  return {
    users: rows,
    total: parseInt(totalCount.rows[0].count),
    page,
    limit,
  };
};

export const getUserDetail = async (userId: string) => {
  const userQuery = `
    SELECT id, first_name, last_name, username, email, is_admin, is_active, is_verified, created_at, last_login_at, last_seen_at
    FROM users
    WHERE id = $1
  `;

  const voiceLogsQuery = `
    SELECT id, attempted_at, success, voice_score, passphrase_score, ip_address
    FROM voice_attempts
    WHERE user_id = $1
    ORDER BY attempted_at DESC
    LIMIT 20
  `;

  const { rows: userRows } = await pool.query(userQuery, [userId]);
  if (userRows.length === 0) return null;

  const { rows: voiceLogs } = await pool.query(voiceLogsQuery, [userId]);

  return {
    user: userRows[0],
    voiceLogs,
  };
};
