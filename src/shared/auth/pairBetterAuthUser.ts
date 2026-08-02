import { PoolClient } from "pg";
import crypto from "crypto";

export interface PairInput {
  userId: number;
  email: string;
  passwordHash: string;
  name: string;
}

/**
 * Lazily creates better-auth pairing rows (a `betterusers` row + a credential
 * `betteraccounts` row) for an existing business user and sets
 * `users.better_auth_user_id`. Idempotent: if the user is already paired it
 * returns the existing better-auth id and does nothing.
 *
 * MUST be called inside an existing transaction (BEGIN by the caller); the
 * caller is responsible for COMMIT/ROLLBACK.
 */
export async function pairBetterAuthUser(
  client: PoolClient,
  { userId, email, passwordHash, name }: PairInput
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    "SELECT better_auth_user_id AS id FROM users WHERE id = $1",
    [userId]
  );
  const existingId = existing.rows[0]?.id;
  if (existingId) return existingId;

  const betterId = crypto.randomUUID();
  await client.query(
    `INSERT INTO betterusers (id, "name", email, "emailVerified", business_user_id)
     VALUES ($1, $2, $3, TRUE, $4)`,
    [betterId, name, email.toLowerCase(), userId]
  );
  // Matches better-auth's credential account shape: accountId = better-user id.
  await client.query(
    `INSERT INTO betteraccounts (id, "accountId", "providerId", "userId", password)
     VALUES ($1, $1, 'credential', $1, $2)`,
    [betterId, passwordHash]
  );
  await client.query(
    "UPDATE users SET better_auth_user_id = $1 WHERE id = $2",
    [betterId, userId]
  );
  return betterId;
}