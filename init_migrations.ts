import { Pool } from 'pg';
async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query('CREATE TABLE IF NOT EXISTS migrations (id SERIAL PRIMARY KEY, name VARCHAR(255) UNIQUE NOT NULL, executed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW())');
  console.log('Created migrations table');
  const result = await pool.query('SELECT * FROM migrations');
  console.log('Migrations:', result.rows);
  await pool.end();
}
main();
