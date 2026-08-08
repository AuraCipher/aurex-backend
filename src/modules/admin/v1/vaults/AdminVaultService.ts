import { pool } from "../../../../shared/db/pool";

export const getAllVaultsData = async (limit: number = 500) => {
  // L4 hardening: explicit columns (never SELECT *) in both queries.
  // vaults    -> EXCLUDES master_password_hash.
  // passwords -> EXCLUDES encrypted_password and confirm_password_hash.
  const vaultsQuery = `
    SELECT id, user_id, name, description, master_username, color, icon, created_at, updated_at
    FROM vaults
    ORDER BY created_at DESC
    LIMIT $1
  `;
  const passwordsQuery = `
    SELECT id, user_id, vault_id, site_name, username, vault_username, vault_email,
           site_url, folder, category, notes, copied_from, created_at, updated_at
    FROM passwords
    ORDER BY created_at DESC
    LIMIT $1
  `;

  const { rows: vaults } = await pool.query(vaultsQuery, [limit]);
  const { rows: passwords } = await pool.query(passwordsQuery, [limit]);

  return { vaults, passwords };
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
