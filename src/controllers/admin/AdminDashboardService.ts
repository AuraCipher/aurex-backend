import { pool } from "../../config/database";

export const getAdminStats = async () => {
  const usersCount = await pool.query("SELECT COUNT(*) FROM users");
  const notesCount = await pool.query("SELECT COUNT(*) FROM notes");
  const vaultsCount = await pool.query("SELECT COUNT(*) FROM vaults");
  const passwordsCount = await pool.query("SELECT COUNT(*) FROM passwords");

  return {
    users: parseInt(usersCount.rows[0].count),
    notes: parseInt(notesCount.rows[0].count),
    vaults: parseInt(vaultsCount.rows[0].count),
    passwords: parseInt(passwordsCount.rows[0].count),
  };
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

export const getRegistrationTrends = async (days: number = 30) => {
  const query = `
    SELECT DATE_TRUNC('day', created_at) as date, COUNT(*) as count
    FROM users
    WHERE created_at >= NOW() - INTERVAL '1 day' * $1
    GROUP BY date
    ORDER BY date ASC
  `;

  const { rows } = await pool.query(query, [days]);
  return rows;
};

export const getVoiceVerificationStats = async () => {
  const query = `
    SELECT
      COUNT(*) FILTER (WHERE success = true) as success_count,
      COUNT(*) FILTER (WHERE success = false) as failure_count
    FROM voice_attempts
    WHERE attempted_at >= NOW() - INTERVAL '30 days'
  `;

  const { rows } = await pool.query(query);
  return {
    success: parseInt(rows[0].success_count),
    failure: parseInt(rows[0].failure_count),
  };
};

export const getNotesMetadata = async () => {
  const totalNotes = await pool.query("SELECT COUNT(*) FROM notes");
  const pinnedNotes = await pool.query("SELECT COUNT(*) FROM notes WHERE is_pinned = true");
  const folderDistribution = await pool.query(`
    SELECT folder, COUNT(*) as count
    FROM notes
    WHERE folder IS NOT NULL
    GROUP BY folder
  `);

  return {
    total: parseInt(totalNotes.rows[0].count),
    pinned: parseInt(pinnedNotes.rows[0].count),
    folders: folderDistribution.rows,
  };
};

export const getVaultMetadata = async () => {
  const totalPasswords = await pool.query("SELECT COUNT(*) FROM passwords");
  const folderDistribution = await pool.query(`
    SELECT folder, COUNT(*) as count
    FROM passwords
    WHERE folder IS NOT NULL
    GROUP BY folder
  `);
  const categoryDistribution = await pool.query(`
    SELECT category, COUNT(*) as count
    FROM passwords
    WHERE category IS NOT NULL
    GROUP BY category
  `);

  return {
    total: parseInt(totalPasswords.rows[0].count),
    folders: folderDistribution.rows,
    categories: categoryDistribution.rows,
  };
};
