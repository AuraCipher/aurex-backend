import { Pool } from 'pg';

export const name = '028_service_auth_nonces';

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 028: Creating service_auth_nonces table...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS service_auth_nonces (
      id          BIGSERIAL PRIMARY KEY,
      jti         UUID NOT NULL UNIQUE,
      consumed    BOOLEAN NOT NULL DEFAULT FALSE,
      consumed_at TIMESTAMPTZ,
      issued_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at  TIMESTAMPTZ NOT NULL
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_nonces_jti_consumed ON service_auth_nonces (jti, consumed);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_nonces_expires ON service_auth_nonces (expires_at);
  `);

  console.log('Migration 028: service_auth_nonces table created');
}

export async function down(pool: Pool): Promise<void> {
  await pool.query(`DROP TABLE IF EXISTS service_auth_nonces`);
  console.log('Migration 028: service_auth_nonces table dropped');
}
