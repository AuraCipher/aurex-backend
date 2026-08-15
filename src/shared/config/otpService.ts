import crypto from "crypto";
import createHttpError from "http-errors";
import { pool } from "../db/pool";
import { config } from "./config";

/**
 * OTP lifecycle: 6-digit numeric code, sha256-hex stored (raw never persisted),
 * single-use (consumed_at), attempt-limited and time-limited. Account created
 * as unverified; a successful verify marks the user verified in BOTH the
 * business `users.is_verified` column and better-auth's `betterusers.emailVerified`.
 */

/** Generate a random 6-digit numeric code (100000..999999). */
export function generateOtp(): string {
  // Dev/test determinism: when OTP_DEV_FIXED is set and the environment is
  // not production, every issued code is that fixed value so automated tests
  // can know it in advance (integration tests read it from backend/.env).
  const fixed = process.env.OTP_DEV_FIXED;
  if (fixed && /^\d{6}$/.test(fixed) && process.env.NODE_ENV !== "production") {
    return fixed;
  }
  return crypto.randomInt(100000, 1000000).toString();
}

/** sha256 hex digest of a code — the only form persisted. */
export function hashOtp(code: string): string {
  return crypto.createHash("sha256").update(code).digest("hex");
}

interface OtpRow {
  id: number;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
}

interface LatestOtpRow {
  created_at: Date;
}

/**
 * Generate, store and return a fresh code for `userId`/`email`.
 * Enforces the resend cooldown: if a still-active OTP exists and its creation
 * is inside the cooldown window, a 429 with code `otp_resend_cooldown` is raised.
 */
export async function issueOtp(userId: number, email: string): Promise<string> {
  const latest = await pool.query<LatestOtpRow>(
    `SELECT created_at
       FROM email_verifications
      WHERE user_id = $1 AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId]
  );

  const pending = latest.rows[0];
  if (pending) {
    const cooldownMs = config.otp_resend_cooldown_seconds * 1000;
    const elapsed = Date.now() - new Date(pending.created_at).getTime();
    if (elapsed < cooldownMs) {
      const remaining = Math.ceil((cooldownMs - elapsed) / 1000);
      throw createHttpError(
        429,
        `Please wait ${remaining}s before requesting a new code`,
        { code: "otp_resend_cooldown" }
      );
    }
  }

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + config.otp_ttl_minutes * 60 * 1000);
  await pool.query(
    `INSERT INTO email_verifications (user_id, email, code_hash, max_attempts, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, email, hashOtp(code), config.otp_max_attempts, expiresAt]
  );
  return code;
}

/**
 * Verify a submitted `code` for a fresh (unconsumed) OTP of `userId`/`email`.
 * On success the OTP row is consumed and the user is marked verified in both
 * `users.is_verified` and `betterusers."emailVerified"`.
 */
export async function verifyOtp(
  userId: number,
  email: string,
  code: string
): Promise<void> {
  const result = await pool.query<OtpRow>(
    `SELECT id, code_hash, attempts, max_attempts, expires_at, consumed_at
       FROM email_verifications
      WHERE user_id = $1 AND email = $2 AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId, email]
  );

  const row = result.rows[0];
  if (!row) {
    throw createHttpError(400, "No pending verification request found", {
      code: "otp_not_found",
    });
  }

  if (row.attempts >= row.max_attempts) {
    throw createHttpError(
      429,
      "Too many verification attempts. Please request a new code.",
      { code: "otp_attempts_exhausted" }
    );
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw createHttpError(400, "Verification code has expired", {
      code: "otp_expired",
    });
  }

  if (hashOtp(code) !== row.code_hash) {
    const newAttempts = row.attempts + 1;
    await pool.query(
      `UPDATE email_verifications SET attempts = $1 WHERE id = $2`,
      [newAttempts, row.id]
    );
    if (newAttempts >= row.max_attempts) {
      throw createHttpError(
        429,
        "Too many verification attempts. Please request a new code.",
        { code: "otp_attempts_exhausted" }
      );
    }
    throw createHttpError(400, "Incorrect verification code", {
      code: "otp_invalid",
    });
  }

  // Success: single-use consume + mark verified in both account tables.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE email_verifications SET consumed_at = now() WHERE id = $1`,
      [row.id]
    );
    await client.query(`UPDATE users SET is_verified = TRUE WHERE id = $1`, [
      userId,
    ]);
    await client.query(
      `UPDATE betterusers SET "emailVerified" = TRUE WHERE business_user_id = $1`,
      [userId]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}