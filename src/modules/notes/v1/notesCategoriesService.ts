import { pool } from "../../../shared/db/pool";

// ── Bulk Rename Category ─────────────────────────────────────
export const bulkUpdateCategory = async (
  userId: number,
  oldCategory: string,
  newCategory: string
): Promise<number> => {
  const query = `
    UPDATE notes
    SET category = $1, updated_at = NOW()
    WHERE user_id = $2 AND category = $3 AND deleted_at IS NULL
  `;

  const result = await pool.query(query, [newCategory, userId, oldCategory]);
  return result.rowCount ?? 0;
};

// ── Bulk Delete Category (sets to Note) ─────────────────────────
export const bulkRemoveCategory = async (
  userId: number,
  categoryName: string
): Promise<number> => {
  const query = `
    UPDATE notes
    SET category = 'Note', updated_at = NOW()
    WHERE user_id = $1 AND category = $2 AND deleted_at IS NULL
  `;

  const result = await pool.query(query, [userId, categoryName]);
  return result.rowCount ?? 0;
};

// ── Move all notes from one category to another ────────────────
export const bulkMoveNotesByCategory = async (
  userId: number,
  fromCategory: string,
  toCategory: string
): Promise<number> => {
  const result = await pool.query(
    `UPDATE notes
     SET category = $1, updated_at = NOW()
     WHERE user_id = $2
       AND LOWER(COALESCE(category, '')) = LOWER($3)
       AND deleted_at IS NULL`,
    [toCategory, userId, fromCategory]
  );
  return result.rowCount ?? 0;
};

// ── Copy all notes from one category into another ──────────────
export const bulkCopyNotesByCategory = async (
  userId: number,
  fromCategory: string,
  toCategory: string
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO notes (user_id, title, content, tags, folder, category, is_pinned, copied_from, created_at, updated_at)
     SELECT user_id, title, content, tags, folder, $1, false, id, NOW(), NOW()
     FROM notes
     WHERE user_id = $2
       AND LOWER(COALESCE(category, '')) = LOWER($3)
       AND deleted_at IS NULL`,
    [toCategory, userId, fromCategory]
  );
  return result.rowCount ?? 0;
};
