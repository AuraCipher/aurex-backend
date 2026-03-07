import { pool } from "../../config/database";
import { VaultRow, VaultListItem, CreateVaultInput, UpdateVaultInput } from "../../types/vault.types";
import { encrypt } from "../../utils/encryption";

// ── Create ──────────────────────────────────────────────────

const createEntry = async (
  userId: number,
  input: CreateVaultInput
): Promise<VaultRow> => {
  // Encrypt the plaintext password before it touches the database
  const encryptedPassword = encrypt(input.password);

  // INSERT a new vault entry tied to the authenticated user
  const query = `
    INSERT INTO passwords (user_id, site_name, username, encrypted_password, site_url, notes)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `;

  const result = await pool.query<VaultRow>(query, [
    userId,
    input.site_name,
    input.username ?? null,
    encryptedPassword,
    input.site_url ?? null,
    input.notes ?? null,
  ]);

  return result.rows[0]!;
};

// ── Get All (safe list — no encrypted_password) ─────────────

const getAllEntries = async (userId: number): Promise<VaultListItem[]> => {
  // SELECT only safe columns — encrypted_password is intentionally excluded
  // so it never leaves the DB unless explicitly requested via single-entry fetch
  const query = `
    SELECT id, site_name, username, site_url, created_at, updated_at
    FROM passwords
    WHERE user_id = $1
    ORDER BY created_at DESC
  `;

  const result = await pool.query<VaultListItem>(query, [userId]);
  return result.rows;
};

// ── Get Single (includes encrypted_password for decryption) ──

const getEntryById = async (
  entryId: number,
  userId: number
): Promise<VaultRow | undefined> => {
  // SELECT full row including encrypted_password — only for single-entry fetch
  const query = `
    SELECT * FROM passwords
    WHERE id = $1 AND user_id = $2
  `;

  const result = await pool.query<VaultRow>(query, [entryId, userId]);
  return result.rows[0];
};

// ── Update ──────────────────────────────────────────────────

const updateEntry = async (
  entryId: number,
  userId: number,
  input: UpdateVaultInput
): Promise<VaultRow | undefined> => {
  // Build SET clause dynamically so we only touch columns the user sent
  const setClauses: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (input.site_name !== undefined) {
    setClauses.push(`site_name = $${paramIndex++}`);
    values.push(input.site_name);
  }
  if (input.username !== undefined) {
    setClauses.push(`username = $${paramIndex++}`);
    values.push(input.username);
  }
  if (input.password !== undefined) {
    // Re-encrypt the new password before storing
    const encryptedPassword = encrypt(input.password);
    setClauses.push(`encrypted_password = $${paramIndex++}`);
    values.push(encryptedPassword);
  }
  if (input.site_url !== undefined) {
    setClauses.push(`site_url = $${paramIndex++}`);
    values.push(input.site_url);
  }
  if (input.notes !== undefined) {
    setClauses.push(`notes = $${paramIndex++}`);
    values.push(input.notes);
  }

  // Always bump updated_at when any field changes
  setClauses.push(`updated_at = NOW()`);

  // UPDATE only the entry owned by this user
  const query = `
    UPDATE passwords
    SET ${setClauses.join(", ")}
    WHERE id = $${paramIndex++} AND user_id = $${paramIndex}
    RETURNING *
  `;

  values.push(entryId, userId);

  const result = await pool.query<VaultRow>(query, values);
  return result.rows[0];
};

// ── Hard Delete ─────────────────────────────────────────────

const deleteEntry = async (
  entryId: number,
  userId: number
): Promise<VaultRow | undefined> => {
  // Permanently remove the row — vault entries use hard delete for security,
  // we don't want encrypted passwords lingering in soft-deleted rows
  const query = `
    DELETE FROM passwords
    WHERE id = $1 AND user_id = $2
    RETURNING *
  `;

  const result = await pool.query<VaultRow>(query, [entryId, userId]);
  return result.rows[0];
};

// ── Search by site_name ─────────────────────────────────────

const searchEntries = async (
  userId: number,
  keyword: string
): Promise<VaultListItem[]> => {
  // ILIKE search on site_name — returns safe columns only (no encrypted_password)
  const query = `
    SELECT id, site_name, username, site_url, created_at, updated_at
    FROM passwords
    WHERE user_id = $1 AND site_name ILIKE $2
    ORDER BY created_at DESC
  `;

  const wildcardKeyword = `%${keyword}%`;
  const result = await pool.query<VaultListItem>(query, [userId, wildcardKeyword]);
  return result.rows;
};

export {
  createEntry,
  getAllEntries,
  getEntryById,
  updateEntry,
  deleteEntry,
  searchEntries,
};
