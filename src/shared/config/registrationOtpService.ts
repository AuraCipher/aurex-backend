import createHttpError from "http-errors";
import { pool } from "../db/pool";
import { config } from "./config";
import { generateOtp, hashOtp } from "./otpService";

/**
 * Session-keyed OTP lifecycle for the 7-step registration flow.
 *
 * Shares the Phase A code-generation/hashing primitives (generateOtp/hashOtp)
 * and the same security properties: 6-digit numeric code, sha256-hex stored
 * (raw never persisted), single-use (consumed_at), attempt-limited and
 * time-limited, 60s resend cooldown. Unlike the post-registration
 * email_verifications table (keyed by user_id), registration OTPs are keyed by
 * the registration_session_id + a channel column because no user row exists
 * until step 7 finalize.
 */

export type OtpChannel = "email" | "phone";

interface LatestOtpRow {
  created_at: Date;
}

interface OtpRow {
  id: number;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
}

/**
 * Generate, store and return a fresh code for a registration session + channel.
 * Honors the 60s resend cooldown on any still-active (unconsumed) OTP.
 */
export async function issueSessionOtp(
  sessionId: string,
  channel: OtpChannel,
  contact: string
): Promise<string> {
  const latest = await pool.query<LatestOtpRow>(
    `SELECT created_at
       FROM registration_otps
      WHERE session_id = $1 AND channel = $2 AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [sessionId, channel]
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
    `INSERT INTO registration_otps (session_id, channel, contact, code_hash, max_attempts, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sessionId, channel, contact, hashOtp(code), config.otp_max_attempts, expiresAt]
  );
  return code;
}

/**
 * Verify a submitted `code` for an active OTP of a session + channel. On success
 * the OTP row is consumed (single-use). The controller then advances the
 * session's verified flag/step.
 */
export async function verifySessionOtp(
  sessionId: string,
  channel: OtpChannel,
  contact: string,
  code: string
): Promise<void> {
  const result = await pool.query<OtpRow>(
    `SELECT id, code_hash, attempts, max_attempts, expires_at, consumed_at
       FROM registration_otps
      WHERE session_id = $1 AND channel = $2 AND contact = $3 AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [sessionId, channel, contact]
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
    await pool.query(`UPDATE registration_otps SET attempts = $1 WHERE id = $2`, [
      newAttempts,
      row.id,
    ]);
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

  // Success: single-use consume.
  await pool.query(`UPDATE registration_otps SET consumed_at = now() WHERE id = $1`, [
    row.id,
  ]);
}