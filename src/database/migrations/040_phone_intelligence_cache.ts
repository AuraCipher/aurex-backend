import { Pool } from 'pg';

export const name = '040_phone_intelligence_cache';

export async function up(pool: Pool): Promise<void> {
  console.log('📞 Migration 040: phone-intelligence self-learning cache...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verified disposable/VOIP verdicts cached at NPA-NXX prefix granularity
    // (first 6 digits of the E.164 digit string). Repeat prefixes cost zero
    // API calls; entries re-verify after 90 days (expires_at).
    await client.query(`
      CREATE TABLE IF NOT EXISTS phone_intelligence_cache (
        prefix VARCHAR(16) PRIMARY KEY,
        is_disposable BOOLEAN NOT NULL DEFAULT FALSE,
        line_type VARCHAR(16) NOT NULL DEFAULT 'unknown',
        confidence NUMERIC(4,3) NOT NULL DEFAULT 0,
        source VARCHAR(32) NOT NULL DEFAULT 'none',
        confirmed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_phone_intelligence_cache_expires
        ON phone_intelligence_cache (expires_at);
    `);

    await client.query('COMMIT');
    console.log('✅ Migration 040 applied.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}