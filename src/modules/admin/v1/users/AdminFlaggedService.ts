import { pool } from "../../../../shared/db/pool";

export interface FlaggedUserRow {
  id: number;
  username: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  created_at: Date;
  registration_fingerprint: string | null;
  pending_review: boolean;
}

export async function getFlaggedUsers(
  page: number,
  limit: number,
  search: string
): Promise<{
  users: FlaggedUserRow[];
  total: number;
  page: number;
  limit: number;
}> {
  const safePage = page > 0 ? page : 1;
  const safeLimit = limit > 0 ? limit : 10;
  const offset = (safePage - 1) * safeLimit;
  const q = search.trim();

  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total
       FROM users
      WHERE pending_review = TRUE
        AND ($1 = '' OR email ILIKE '%' || $1 || '%'
                     OR username ILIKE '%' || $1 || '%')`,
    [q]
  );
  const total = parseInt(countRes.rows[0]?.total ?? "0", 10);

  const rows = await pool.query<FlaggedUserRow>(
    `SELECT id, username, email, first_name, last_name, created_at,
            registration_fingerprint, pending_review
       FROM users
      WHERE pending_review = TRUE
        AND ($1 = '' OR email ILIKE '%' || $1 || '%'
                     OR username ILIKE '%' || $1 || '%')
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3`,
    [q, safeLimit, offset]
  );

  return {
    users: rows.rows,
    total,
    page: safePage,
    limit: safeLimit,
  };
}

/**
 * Approve (clear pending_review + insert device_registrations) or reject
 * (hard-delete user). Returns false when the user id does not exist.
 */
export async function approveRegistration(
  userId: number,
  approved: boolean
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query<{
      id: number;
      registration_fingerprint: string | null;
    }>(
      `SELECT id, registration_fingerprint FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    if ((existing.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    if (!approved) {
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await client.query("COMMIT");
      return true;
    }

    await client.query(
      `UPDATE users SET pending_review = FALSE, updated_at = NOW() WHERE id = $1`,
      [userId]
    );

    const fp = existing.rows[0]?.registration_fingerprint;
    if (fp) {
      await client.query(
        `INSERT INTO device_registrations (device_fingerprint, user_id, ip)
         VALUES ($1, $2, NULL)
         ON CONFLICT (user_id) DO NOTHING`,
        [fp, userId]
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
}
