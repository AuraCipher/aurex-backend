import { pool } from "../../config/database";
import { VaultRow, VaultListItem, CreateVaultInput, UpdateVaultInput } from "../../types/vault.types";
import { encrypt } from "../../utils/encryption";
import bcrypt from "bcryptjs";

// ── Create ──────────────────────────────────────────────────

const createEntry = async (
  userId: number,
  input: CreateVaultInput
): Promise<VaultRow> => {
  // Encrypt the plaintext password before it touches the database
  const encryptedPassword = encrypt(input.password);

  // Also hash it for the confirm_password_hash column (per migration 012)
  const confirmPasswordHash = await bcrypt.hash(input.password, 10);

  // INSERT a new vault entry tied to the authenticated user
  const query = `
    INSERT INTO passwords (
      user_id, site_name, username, vault_username, vault_email,
      encrypted_password, confirm_password_hash, site_url,
      folder, category, notes, vault_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *
  `;

  const result = await pool.query<VaultRow>(query, [
    userId,
    input.site_name,
    input.username ?? null,
    input.vault_username ?? null,
    input.vault_email ?? null,
    encryptedPassword,
    confirmPasswordHash,
    input.site_url ?? null,
    input.folder ?? 'Uncategorized',
    input.category ?? 'Login',
    input.notes ?? null,
    input.vault_id ?? null,
  ]);

  return result.rows[0]!;
};

// ── Get All (safe list — no encrypted_password) ─────────────

const getAllEntries = async (userId: number, vaultId?: number): Promise<VaultListItem[]> => {
  // SELECT only safe columns — encrypted_password is intentionally excluded
  let query = `
    SELECT id, site_name, username, vault_username, vault_email, site_url, folder, category, vault_id, created_at, updated_at
    FROM passwords
    WHERE user_id = $1
  `;
  const params: any[] = [userId];

  if (vaultId) {
    query += ` AND vault_id = $2`;
    params.push(vaultId);
  }

  query += ` ORDER BY created_at DESC`;

  const result = await pool.query<VaultListItem>(query, params);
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
  if (input.vault_username !== undefined) {
    setClauses.push(`vault_username = $${paramIndex++}`);
    values.push(input.vault_username);
  }
  if (input.vault_email !== undefined) {
    setClauses.push(`vault_email = $${paramIndex++}`);
    values.push(input.vault_email);
  }
  if (input.password !== undefined) {
    // Re-encrypt the new password before storing
    const encryptedPassword = encrypt(input.password);
    setClauses.push(`encrypted_password = $${paramIndex++}`);
    values.push(encryptedPassword);

    // Also update confirm_password_hash
    const confirmPasswordHash = await bcrypt.hash(input.password, 10);
    setClauses.push(`confirm_password_hash = $${paramIndex++}`);
    values.push(confirmPasswordHash);
  }
  if (input.site_url !== undefined) {
    setClauses.push(`site_url = $${paramIndex++}`);
    values.push(input.site_url);
  }
  if (input.folder !== undefined) {
    setClauses.push(`folder = $${paramIndex++}`);
    values.push(input.folder);
  }
  if (input.category !== undefined) {
    setClauses.push(`category = $${paramIndex++}`);
    values.push(input.category);
  }
  if (input.notes !== undefined) {
    setClauses.push(`notes = $${paramIndex++}`);
    values.push(input.notes);
  }
  if (input.vault_id !== undefined) {
    setClauses.push(`vault_id = $${paramIndex++}`);
    values.push(input.vault_id);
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
  keyword: string,
  vaultId?: number
): Promise<VaultListItem[]> => {
  // ILIKE search on site_name and other identifiers — returns safe columns only
  let query = `
    SELECT id, site_name, username, vault_username, vault_email, site_url, folder, category, vault_id, created_at, updated_at
    FROM passwords
    WHERE user_id = $1 AND (site_name ILIKE $2 OR vault_username ILIKE $2 OR vault_email ILIKE $2)
  `;
  const wildcardKeyword = `%${keyword}%`;
  const params: any[] = [userId, wildcardKeyword];

  if (vaultId) {
    query += ` AND vault_id = $3`;
    params.push(vaultId);
  }

  query += ` ORDER BY created_at DESC`;

  const result = await pool.query<VaultListItem>(query, params);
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

// Move single password to different folder (within same vault)
export const movePasswordToFolder = async (
  userId: number,
  passwordId: number,
  toFolder: string
): Promise<object | null> => {
  const result = await pool.query(
    `UPDATE passwords SET folder = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3
     RETURNING *`,
    [toFolder, passwordId, userId]
  );
  return result.rows[0] ?? null;
};

// Move single password to different vault
export const movePasswordToVault = async (
  userId: number,
  passwordId: number,
  toVaultId: number
): Promise<object | null> => {
  const result = await pool.query(
    `UPDATE passwords SET vault_id = $1, updated_at = NOW()
     WHERE id = $2 AND user_id = $3
     RETURNING *`,
    [toVaultId, passwordId, userId]
  );
  return result.rows[0] ?? null;
};

// Move ALL passwords from one folder to another (within same vault)
export const bulkMovePasswordsByFolder = async (
  userId: number,
  vaultId: number,
  fromFolder: string,
  toFolder: string
): Promise<number> => {
  const result = await pool.query(
    `UPDATE passwords
     SET folder = $1, updated_at = NOW()
     WHERE user_id = $2 AND vault_id = $3
       AND LOWER(COALESCE(folder, '')) = LOWER($4)`,
    [toFolder, userId, vaultId, fromFolder]
  );
  return result.rowCount ?? 0;
};

// Move ALL passwords from one category to another (within same vault)
export const bulkMovePasswordsByCategory = async (
  userId: number,
  vaultId: number,
  fromCategory: string,
  toCategory: string
): Promise<number> => {
  const result = await pool.query(
    `UPDATE passwords
     SET category = $1, updated_at = NOW()
     WHERE user_id = $2 AND vault_id = $3
       AND LOWER(COALESCE(category, '')) = LOWER($4)`,
    [toCategory, userId, vaultId, fromCategory]
  );
  return result.rowCount ?? 0;
};

// Move ALL passwords from one vault to another
export const bulkMovePasswordsToVault = async (
  userId: number,
  fromVaultId: number,
  toVaultId: number
): Promise<number> => {
  const result = await pool.query(
    `UPDATE passwords
     SET vault_id = $1, updated_at = NOW()
     WHERE user_id = $2 AND vault_id = $3`,
    [toVaultId, userId, fromVaultId]
  );
  return result.rowCount ?? 0;
};

// Copy single password (creates new entry, copied_from reference)
export const copyPassword = async (
  userId: number,
  passwordId: number,
  overrides: { folder?: string; category?: string; vault_id?: number }
): Promise<object | null> => {
  const result = await pool.query(
    `INSERT INTO passwords
       (user_id, site_name, username, vault_username, vault_email, encrypted_password,
        confirm_password_hash, site_url, folder, category, notes, vault_id,
        copied_from, created_at, updated_at)
     SELECT
       user_id, site_name, username, vault_username, vault_email, encrypted_password,
       confirm_password_hash, site_url,
       COALESCE($3, folder),
       COALESCE($4, category),
       notes,
       COALESCE($5, vault_id),
       id, NOW(), NOW()
     FROM passwords
     WHERE id = $1 AND user_id = $2
     RETURNING *`,
    [passwordId, userId,
     overrides.folder ?? null,
     overrides.category ?? null,
     overrides.vault_id ?? null]
  );
  return result.rows[0] ?? null;
};

// Copy ALL passwords from one folder to another (within same vault)
export const bulkCopyPasswordsByFolder = async (
  userId: number,
  vaultId: number,
  fromFolder: string,
  toFolder: string
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO passwords
       (user_id, site_name, username, vault_username, vault_email, encrypted_password,
        confirm_password_hash, site_url, folder, category, notes, vault_id,
        copied_from, created_at, updated_at)
     SELECT
       user_id, site_name, username, vault_username, vault_email, encrypted_password,
       confirm_password_hash, site_url, $1, category, notes, vault_id,
       id, NOW(), NOW()
     FROM passwords
     WHERE user_id = $2 AND vault_id = $3
       AND LOWER(COALESCE(folder, '')) = LOWER($4)`,
    [toFolder, userId, vaultId, fromFolder]
  );
  return result.rowCount ?? 0;
};

// Copy ALL passwords from one vault to another
export const bulkCopyPasswordsToVault = async (
  userId: number,
  fromVaultId: number,
  toVaultId: number
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO passwords
       (user_id, site_name, username, vault_username, vault_email, encrypted_password,
        confirm_password_hash, site_url, folder, category, notes, vault_id,
        copied_from, created_at, updated_at)
     SELECT
       user_id, site_name, username, vault_username, vault_email, encrypted_password,
       confirm_password_hash, site_url, folder, category, notes, $1,
       id, NOW(), NOW()
     FROM passwords
     WHERE user_id = $2 AND vault_id = $3`,
    [toVaultId, userId, fromVaultId]
  );
  return result.rowCount ?? 0;
};
