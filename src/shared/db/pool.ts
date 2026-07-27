import { config } from "../config/config";
import { Pool } from 'pg';

export const pool = new Pool({
    connectionString: config.database_url,
});

export async function testDatabaseConnection(): Promise<void> {
  try {
    const client = await pool.connect();
    const result = await client.query('SELECT NOW()');
    console.log('✅ Database connected successfully at:', result.rows[0].now);
    client.release();
  } catch (error) {
    if (error instanceof Error) {
      console.error('❌ Database connection error:', error.message);
    } else {
      console.error('❌ Database connection error:', error);
    }
    // Don't exit process - let server handle it
    throw error;
  }
}

// Graceful shutdown
export async function closeDatabaseConnection(): Promise<void> {
  try {
    await pool.end();
    console.log('Database connection pool closed');
  } catch (error) {
    console.error('Error closing database pool:', error);
  }
}