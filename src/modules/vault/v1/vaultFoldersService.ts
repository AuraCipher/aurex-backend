import { pool } from "../../../shared/db/pool";

// ── Move single password to different folder (within same vault) ──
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

// ── Move single password to different vault ──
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

// ── Move ALL passwords from one folder to another (within same vault) ──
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

// ── Move ALL passwords from one vault to another ──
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

// ── Copy ALL passwords from one folder to another (within same vault) ──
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

// ── Copy ALL passwords from one vault to another ──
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

// ── Copy single password (creates new entry, copied_from reference) ──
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
