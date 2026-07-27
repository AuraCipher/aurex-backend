import { pool } from "../../../../shared/db/pool";

export const getAllNotesData = async (limit: number = 500) => {
  const query = `SELECT * FROM notes ORDER BY created_at DESC LIMIT $1`;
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
