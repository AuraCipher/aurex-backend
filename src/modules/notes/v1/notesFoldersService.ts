import { pool } from "../../../shared/db/pool";

// ── Bulk Rename Folder ───────────────────────────────────────
export const bulkUpdateFolder = async (
  userId: number,
  oldFolder: string,
  newFolder: string
): Promise<number> => {
  const query = `
    UPDATE notes
    SET folder = $1, updated_at = NOW()
    WHERE user_id = $2 AND folder = $3 AND deleted_at IS NULL
  `;

  const result = await pool.query(query, [newFolder, userId, oldFolder]);
  return result.rowCount ?? 0;
};

// ── Bulk Delete Folder (sets to General) ───────────────────────
export const bulkRemoveFolder = async (
  userId: number,
  folderName: string
): Promise<number> => {
  const query = `
    UPDATE notes
    SET folder = 'General', updated_at = NOW()
    WHERE user_id = $1 AND folder = $2 AND deleted_at IS NULL
  `;

  const result = await pool.query(query, [userId, folderName]);
  return result.rowCount ?? 0;
};

// ── Move all notes from one folder to another ──────────────────
export const bulkMoveNotesByFolder = async (
  userId: number,
  fromFolder: string,
  toFolder: string
): Promise<number> => {
  const result = await pool.query(
    `UPDATE notes
     SET folder = $1, updated_at = NOW()
     WHERE user_id = $2
       AND LOWER(COALESCE(folder, '')) = LOWER($3)
       AND deleted_at IS NULL`,
    [toFolder, userId, fromFolder]
  );
  return result.rowCount ?? 0;
};

// ── Copy all notes from one folder into another ────────────────
export const bulkCopyNotesByFolder = async (
  userId: number,
  fromFolder: string,
  toFolder: string
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO notes (user_id, title, content, tags, folder, category, is_pinned, copied_from, created_at, updated_at)
     SELECT user_id, title, content, tags, $1, category, false, id, NOW(), NOW()
     FROM notes
     WHERE user_id = $2
       AND LOWER(COALESCE(folder, '')) = LOWER($3)
       AND deleted_at IS NULL`,
    [toFolder, userId, fromFolder]
  );
  return result.rowCount ?? 0;
};
