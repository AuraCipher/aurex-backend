import { Pool } from 'pg';

export async function createMigrationTable(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) UNIQUE NOT NULL,
      executed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `);
}

export async function isMigrationExecuted(
  pool: Pool,
  name: string
): Promise<boolean> {
  const result = await pool.query(
    'SELECT * FROM migrations WHERE name = $1',
    [name]
  );
  return result.rows.length > 0;
}

export async function recordMigration(
  pool: Pool,
  name: string
): Promise<void> {
  await pool.query(
    'INSERT INTO migrations (name) VALUES ($1)',
    [name]
  );
  console.log(`📝 Recorded migration: ${name}`);
}

export async function removeMigration(
  pool: Pool,
  name: string
): Promise<void> {
  await pool.query(
    'DELETE FROM migrations WHERE name = $1',
    [name]
  );
  console.log(`🗑️  Removed migration record: ${name}`);
}

export async function getLastMigration(pool: Pool): Promise<string | null> {
  const result = await pool.query(
    'SELECT name FROM migrations ORDER BY executed_at DESC LIMIT 1'
  );
  return result.rows.length > 0 ? result.rows[0].name : null;
}