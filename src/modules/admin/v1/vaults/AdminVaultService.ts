import { pool } from "../../../../shared/db/pool";

export const getAllVaultsData = async (limit: number = 500) => {
  const vaultsQuery = `SELECT * FROM vaults ORDER BY created_at DESC LIMIT $1`;
  const passwordsQuery = `SELECT * FROM passwords ORDER BY created_at DESC LIMIT $1`;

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
