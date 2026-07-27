import { pool } from "../../../../shared/db/pool";

export const getAllUsersData = async (limit: number = 500) => {
  const query = `
    SELECT * FROM users
    ORDER BY created_at DESC
    LIMIT $1
  `;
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
