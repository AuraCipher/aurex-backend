import { pool } from "../../config/database";
import { NoteRow, CreateNoteInput, UpdateNoteInput } from "../../types/note.types";

// ── Create ──────────────────────────────────────────────────

const createNote = async (
  userId: number,
  input: CreateNoteInput
): Promise<NoteRow> => {
  // INSERT a new note tied to the authenticated user
  const query = `
    INSERT INTO notes (user_id, title, content, tags, folder, category)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `;

  const result = await pool.query<NoteRow>(query, [
    userId,
    input.title,
    input.content ?? null,
    input.tags ?? [],
    input.folder ?? 'General',
    input.category ?? 'Note',
  ]);

  return result.rows[0]!;
};

// ── Get All (active only, newest first) ─────────────────────

const getAllNotes = async (userId: number): Promise<NoteRow[]> => {
  // SELECT all non-deleted notes for this user, pinned first, then newest
  const query = `
    SELECT * FROM notes
    WHERE user_id = $1 AND deleted_at IS NULL
    ORDER BY is_pinned DESC, created_at DESC
  `;

  const result = await pool.query<NoteRow>(query, [userId]);
  return result.rows;
};

// ── Get Single ──────────────────────────────────────────────

const getNoteById = async (
  noteId: number,
  userId: number
): Promise<NoteRow | undefined> => {
  // SELECT a single non-deleted note owned by this user
  const query = `
    SELECT * FROM notes
    WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
  `;

  const result = await pool.query<NoteRow>(query, [noteId, userId]);
  return result.rows[0];
};

// ── Update ──────────────────────────────────────────────────

const updateNote = async (
  noteId: number,
  userId: number,
  input: UpdateNoteInput
): Promise<NoteRow | undefined> => {
  // Build SET clause dynamically so we only touch columns the user sent
  const setClauses: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (input.title !== undefined) {
    setClauses.push(`title = $${paramIndex++}`);
    values.push(input.title);
  }
  if (input.content !== undefined) {
    setClauses.push(`content = $${paramIndex++}`);
    values.push(input.content);
  }
  if (input.tags !== undefined) {
    setClauses.push(`tags = $${paramIndex++}`);
    values.push(input.tags);
  }
  if (input.is_pinned !== undefined) {
    setClauses.push(`is_pinned = $${paramIndex++}`);
    values.push(input.is_pinned);
  }
  if (input.folder !== undefined) {
    setClauses.push(`folder = $${paramIndex++}`);
    values.push(input.folder);
  }
  if (input.category !== undefined) {
    setClauses.push(`category = $${paramIndex++}`);
    values.push(input.category);
  }

  // Always bump updated_at when any field changes
  setClauses.push(`updated_at = NOW()`);

  // UPDATE only the note owned by this user and not soft-deleted
  const query = `
    UPDATE notes
    SET ${setClauses.join(", ")}
    WHERE id = $${paramIndex++} AND user_id = $${paramIndex}
      AND deleted_at IS NULL
    RETURNING *
  `;

  values.push(noteId, userId);

  const result = await pool.query<NoteRow>(query, values);
  return result.rows[0];
};

// ── Soft Delete ─────────────────────────────────────────────

const softDeleteNote = async (
  noteId: number,
  userId: number
): Promise<NoteRow | undefined> => {
  // SET deleted_at timestamp instead of removing the row
  const query = `
    UPDATE notes
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
    RETURNING *
  `;

  const result = await pool.query<NoteRow>(query, [noteId, userId]);
  return result.rows[0];
};

// ── Search ──────────────────────────────────────────────────

const searchNotes = async (
  userId: number,
  keyword: string
): Promise<NoteRow[]> => {
  // ILIKE search across title and content for the given keyword
  const query = `
    SELECT * FROM notes
    WHERE user_id = $1
      AND deleted_at IS NULL
      AND (title ILIKE $2 OR content ILIKE $2)
    ORDER BY is_pinned DESC, created_at DESC
  `;

  const wildcardKeyword = `%${keyword}%`;
  const result = await pool.query<NoteRow>(query, [userId, wildcardKeyword]);
  return result.rows;
};

// ── Pin / Unpin ─────────────────────────────────────────────

const togglePinNote = async (
  noteId: number,
  userId: number,
  isPinned: boolean
): Promise<NoteRow | undefined> => {
  // SET is_pinned to the requested value for the user's note
  const query = `
    UPDATE notes
    SET is_pinned = $1, updated_at = NOW()
    WHERE id = $2 AND user_id = $3 AND deleted_at IS NULL
    RETURNING *
  `;

  const result = await pool.query<NoteRow>(query, [isPinned, noteId, userId]);
  return result.rows[0];
};

// ── Bulk Update Folder ───────────────────────────────────────

const bulkUpdateFolder = async (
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

// ── Bulk Update Category ─────────────────────────────────────

const bulkUpdateCategory = async (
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

// ── Bulk Delete Folder (sets to General) ───────────────────────

const bulkRemoveFolder = async (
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

// ── Bulk Delete Category (sets to Note) ─────────────────────────

const bulkRemoveCategory = async (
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

// Move all notes from one folder to another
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

// Move all notes from one category to another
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

// Copy a single note (creates a new note with copied_from reference)
export const copyNote = async (
  userId: number,
  noteId: number,
  overrides: { folder?: string; category?: string; title?: string }
): Promise<any | null> => {
  const result = await pool.query(
    `INSERT INTO notes (user_id, title, content, tags, folder, category, is_pinned, copied_from, created_at, updated_at)
     SELECT
       user_id,
       COALESCE($3, title || ' (copy)'),
       content, tags,
       COALESCE($4, folder),
       COALESCE($5, category),
       false,
       id,
       NOW(), NOW()
     FROM notes
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
     RETURNING *`,
    [noteId, userId, overrides.title ?? null, overrides.folder ?? null, overrides.category ?? null]
  );
  return result.rows[0] ?? null;
};

// Copy all notes from one folder into another (new entries)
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

// Copy all notes from one category into another
export const bulkCopyNotesByCategory = async (
  userId: number,
  fromCategory: string,
  toCategory: string
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO notes (user_id, title, content, tags, folder, $1, is_pinned, copied_from, created_at, updated_at)
     SELECT user_id, title, content, tags, folder, $1, false, id, NOW(), NOW()
     FROM notes
     WHERE user_id = $2
       AND LOWER(COALESCE(category, '')) = LOWER($3)
       AND deleted_at IS NULL`,
    [toCategory, userId, fromCategory]
  );
  return result.rowCount ?? 0;
};

export {
  createNote,
  getAllNotes,
  getNoteById,
  updateNote,
  softDeleteNote,
  searchNotes,
  togglePinNote,
  bulkUpdateFolder,
  bulkUpdateCategory,
  bulkRemoveFolder,
  bulkRemoveCategory,
};
