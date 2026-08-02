import { Pool } from 'pg';
import crypto from 'crypto';

export const name = '029_better_auth_tables';

export function generateUuid(): string {
  return crypto.randomUUID();
}

export async function up(pool: Pool): Promise<void> {
  console.log('📊 Migration 029: Creating better-auth tables (betterusers/betteraccounts/sessions/verifications)...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // better-auth `user` table (modelName: "betterusers").
    // Columns are camelCase (quoted) so they match what better-auth's kysely
    // adapter reads/writes (it emits "userId", "providerId", ...).
    await client.query(`
      CREATE TABLE IF NOT EXISTS betterusers (
        id               TEXT PRIMARY KEY NOT NULL,
        "name"           TEXT NOT NULL,
        email            TEXT NOT NULL UNIQUE,
        "emailVerified"  BOOLEAN NOT NULL DEFAULT FALSE,
        image            TEXT,
        business_user_id INTEGER,
        "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt"      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // better-auth `account` table (modelName: "betteraccounts")
    await client.query(`
      CREATE TABLE IF NOT EXISTS betteraccounts (
        id                    TEXT PRIMARY KEY,
        "accountId"           TEXT NOT NULL,
        "providerId"          TEXT NOT NULL,
        "userId"              TEXT NOT NULL REFERENCES betterusers(id) ON DELETE CASCADE,
        "accessToken"         TEXT,
        "refreshToken"        TEXT,
        "idToken"             TEXT,
        "accessTokenExpiresAt" TIMESTAMPTZ,
        "refreshTokenExpiresAt" TIMESTAMPTZ,
        scope                 TEXT,
        password              TEXT,
        "createdAt"           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt"           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // better-auth `session` table (modelName: "sessions")
    await client.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        id          TEXT PRIMARY KEY NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        token       TEXT NOT NULL UNIQUE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "ipAddress" TEXT,
        "userAgent" TEXT,
        "userId"    TEXT NOT NULL REFERENCES betterusers(id) ON DELETE CASCADE
      )
    `);

    // better-auth `verification` table (modelName: "verifications")
    await client.query(`
      CREATE TABLE IF NOT EXISTS verifications (
        id          TEXT PRIMARY KEY NOT NULL,
        identifier  TEXT NOT NULL,
        value       TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Indexes better-auth's kysely adapter expects (foreign-key lookups).
    await client.query(`CREATE INDEX IF NOT EXISTS sessions_userId_idx ON sessions ("userId")`);
    await client.query(`CREATE INDEX IF NOT EXISTS betteraccounts_userId_idx ON betteraccounts ("userId")`);
    await client.query(`CREATE INDEX IF NOT EXISTS verifications_identifier_idx ON verifications (identifier)`);

    // Reverse-map int users.id -> better-auth uuid on the business table.
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS better_auth_user_id TEXT`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_users_better_auth_id ON users (better_auth_user_id)`);

    // Backfill existing users: idempotent (only rows with better_auth_user_id IS NULL).
    const result = await client.query<{ id: number; email: string; username: string | null; first_name: string | null; last_name: string | null; password_hash: string }>(
      `SELECT id, email, username, first_name, last_name, password_hash
         FROM users
        WHERE better_auth_user_id IS NULL`
    );

    for (const user of result.rows) {
      const betterId = generateUuid();
      const name = buildName(user.first_name, user.last_name, user.username, user.email);

      await client.query(
        `INSERT INTO betterusers (id, "name", email, "emailVerified", business_user_id)
         VALUES ($1, $2, $3, TRUE, $4)`,
        [betterId, name, user.email.toLowerCase(), user.id]
      );

      // match better-auth's credential account: accountId = the better-user id.
      await client.query(
        `INSERT INTO betteraccounts (id, "accountId", "providerId", "userId", password)
         VALUES ($1, $1, 'credential', $1, $2)`,
        [betterId, user.password_hash]
      );

      await client.query(
        `UPDATE users SET better_auth_user_id = $1 WHERE id = $2`,
        [betterId, user.id]
      );
    }

    await client.query('COMMIT');
    console.log(`Migration 029: better-auth tables created; paired ${result.rows.length} user(s)`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function buildName(firstName: string | null, lastName: string | null, username: string | null, email: string): string {
  if (firstName && lastName) return `${firstName} ${lastName}`;
  return username ?? email;
}

export async function down(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Drop only better-auth tables and the added column.
    // Do NOT drop existing business `users` rows.
    await client.query(`DROP TABLE IF EXISTS verifications`);
    await client.query(`DROP TABLE IF EXISTS sessions`);
    await client.query(`DROP TABLE IF EXISTS betteraccounts`);
    await client.query(`DROP TABLE IF EXISTS betterusers`);
    await client.query(`DROP INDEX IF EXISTS idx_users_better_auth_id`);
    await client.query(`ALTER TABLE users DROP COLUMN IF EXISTS better_auth_user_id`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}