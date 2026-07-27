import { pool } from "../../../shared/db/pool";

// ── Move ALL passwords from one category to another (within same vault) ──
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

// ── Copy ALL passwords from one category to another (within same vault) ──
// Note: This logic was missing or combined in vaultService.ts, let's make it consistent.
export const bulkCopyPasswordsByCategory = async (
  userId: number,
  vaultId: number,
  fromCategory: string,
  toCategory: string
): Promise<number> => {
  const result = await pool.query(
    `INSERT INTO passwords
       (user_id, site_name, username, vault_username, vault_email, encrypted_password,
        confirm_password_hash, site_url, folder, category, notes, vault_id,
        copied_from, created_at, updated_at)
     SELECT
       user_id, site_name, username, vault_username, vault_email, encrypted_password,
       confirm_password_hash, site_url, folder, $1, notes, vault_id,
       id, NOW(), NOW()
     FROM passwords
     WHERE user_id = $2 AND vault_id = $3
       AND LOWER(COALESCE(category, '')) = LOWER($4)`,
    [toCategory, userId, vaultId, fromCategory]
  );
  return result.rowCount ?? 0;
};
