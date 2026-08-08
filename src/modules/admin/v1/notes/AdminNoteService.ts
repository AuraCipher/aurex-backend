import { pool } from "../../../../shared/db/pool";

export const getAllNotesData = async (limit: number = 500) => {
  // L4 hardening: explicit column list (no credentials in notes, but SELECT *
  // is banned for admin exports regardless). copied_from is the int FK to the
  // source note, not a secret.
  const query = `
    SELECT id, user_id, title, content, tags, is_pinned, deleted_at,
           folder, category, copied_from, created_at, updated_at
    FROM notes
    ORDER BY created_at DESC
    LIMIT $1
  `;
  const { rows } = await pool.query(query, [limit]);
  return rows;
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
