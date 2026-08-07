import crypto from "crypto";
import createHttpError from "http-errors";
import { pool } from "../db/pool";
import { config } from "./config";
import { generateOtp, hashOtp } from "./otpService";

/**
 * Step-up login OTP lifecycle.
 *
 * A step-up OTP is minted when an unknown/new device tries to log in: instead of
 * handing out a session, the backend issues a `login_otps` row keyed by a random
 * `step_up_id` (uuid) and emails the 6-digit code. Verifying the code on
 * /login/step-up/verify upgrades the unproven device to a trusted device and
 * mints the real session.
 *
 * Shares the Phase A primitives (generateOtp/hashOtp) and the exact security
 * properties of email_verifications / registration_otps: sha256-hex code stored
 * (raw never persisted), single-use (consumed_at), attempt-limited, time-limited
 * and a 60s resend cooldown. The `step_up_id` is what the client round-trips; the
 * raw code is never returned to the API caller (only emailed).
 */

interface LatestStepUpRow {
  created_at: Date;
}

interface StepUpRow {
  step_up_id: string;
  id: number;
  user_id: number;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
  /** Fingerprint of the device that ISSUED this step-up (bound at /login). */
  device_fingerprint: string | null;
}

export interface StepUpIssued {
  /** Random uuid bound to this step-up attempt; sent to the client. */
  stepUpId: string;
  /** Raw 6-digit code — emailed, never returned to the API caller. */
  code: string;
  /** TTL in seconds. */
  expiresIn: number;
}

/**
 * Flip a login-otp row to consumed so it can never be matched again. Used when a
 * lineage is exhausted (attempts reached the lifetime budget) — we burn the row
 * so the client must re-enter /login (minting a fresh lineage) rather than keep
 * polling a dead step_up_id. Profiled: a zero rowCount here is benign (the row
 * may already be gone).
 */
async function consumeStepUpRow(id: number): Promise<void> {
  await pool.query(`UPDATE login_otps SET consumed_at = now() WHERE id = $1`, [id]);
}

/**
 * Issue a fresh step-up OTP for a login on a new device. Enforces the resend
 * cooldown against any still-active step-up for the same user.
 */
export async function issueLoginStepUp(
  userId: number,
  fp: string
): Promise<StepUpIssued> {
  // Opportunistic self-cleanup: expired rows for this user never block a new
  // code and don't accumulate (mirrors the nonce-sweep hygiene).
  await pool.query(
    `DELETE FROM login_otps WHERE user_id = $1 AND expires_at < now()`,
    [userId]
  );

  const latest = await pool.query<LatestStepUpRow>(
    `SELECT created_at
       FROM login_otps
      WHERE user_id = $1 AND consumed_at IS NULL AND expires_at > now()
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

  const stepUpId = crypto.randomUUID();
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + config.step_up_ttl_minutes * 60 * 1000);
  // max_attempts is the LINEAGE lifetime budget (config.step_up_lifetime_max_attempts),
  // NOT the per-code otp_max_attempts: because resends slide created_at on the
  // SAME row and never reset `attempts`, all wrong guesses across every resend
  // of this one step_up_id accumulate to a hard cap.
  // The ISSUANCE fingerprint is stored so verifyLoginStepUp can refuse a code
  // presented from any OTHER device (step_up_device_mismatch). See migration 034.
  await pool.query(
    `INSERT INTO login_otps (step_up_id, user_id, code_hash, max_attempts, expires_at, device_fingerprint)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [stepUpId, userId, hashOtp(code), config.step_up_lifetime_max_attempts, expiresAt, fp]
  );

  return { stepUpId, code, expiresIn: config.step_up_ttl_minutes * 60 };
}

/**
 * Verify a submitted `code` for an active step-up by its `step_up_id`. On
 * success the row is consumed (single-use) so the same code can't be replayed.
 *
 * Returns the BUSINESS user id the OTP was minted for — callers MUST reject a
 * login whose `identifier` resolves to a different user (the "step-up OTP is a
 * second factor for a SPECIFIC account" guarantee).
 */
export async function verifyLoginStepUp(
  stepUpId: string,
  code: string,
  presentedFp: string
): Promise<number> {
  const result = await pool.query<StepUpRow>(
    `SELECT id, step_up_id, code_hash, attempts, max_attempts, expires_at, consumed_at, user_id, device_fingerprint
       FROM login_otps
      WHERE step_up_id = $1 AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [stepUpId]
  );

  const row = result.rows[0];
  if (!row) {
    throw createHttpError(404, "No pending step-up verification found", {
      code: "step_up_not_found",
    });
  }

  // M2: the code is bound to the device that ISSUED it (migration 034). If the
  // verify request comes from a DIFFERENT device, reject WITHOUT consuming the
  // row or spending an attempt — an attacker holding a stolen code cannot mint a
  // trusted_devices row for a fingerprint of their choosing, and the legitimate
  // user gets to retry from the right device.
  if (row.device_fingerprint !== null && row.device_fingerprint !== presentedFp) {
    throw createHttpError(
      403,
      "This code was issued for a different device - restart the login.",
      { code: "step_up_device_mismatch" }
    );
  }

  // Lifetime budget already exhausted (spread across prior resends of this
  // lineage). Burn the row and make the client restart the login over; a new
  // /login mints a fresh lineage with attempts=0. Distinct code
  // `step_up_exhausted` (NOT `otp_attempts_exhausted`, which stays for the
  // registration/email OTP service).
  if (row.attempts >= row.max_attempts) {
    await consumeStepUpRow(row.id);
    throw createHttpError(429, "Too many attempts. Please start the login over.", {
      code: "step_up_exhausted",
    });
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw createHttpError(400, "Verification code has expired", {
      code: "otp_expired",
    });
  }

  if (hashOtp(code) !== row.code_hash) {
    const newAttempts = row.attempts + 1;
    await pool.query(`UPDATE login_otps SET attempts = $1 WHERE id = $2`, [
      newAttempts,
      row.id,
    ]);
    if (newAttempts >= row.max_attempts) {
      // The guess that hit the lifetime cap consumes the row too.
      await consumeStepUpRow(row.id);
      throw createHttpError(429, "Too many attempts. Please start the login over.", {
        code: "step_up_exhausted",
      });
    }
    throw createHttpError(400, "Incorrect verification code", {
      code: "otp_invalid",
    });
  }

  // Atomic single-use claim: only an unconsumed row can flip to consumed. A zero
  // rowCount means another concurrent request already consumed it (TOCTOU guard).
  const consumed = await pool.query<{ id: number }>(
    `UPDATE login_otps SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL
       RETURNING id`,
    [row.id]
  );
  if (consumed.rowCount !== 1) {
    throw createHttpError(404, "No pending step-up verification found", {
      code: "step_up_not_found",
    });
  }

  return row.user_id;
}

/**
 * Reissue the code for an already-active step-up (resend), honoring the same
 * cooldown as issue. Returns the new code (for emailing — never returned to the
 * caller) plus the account's email address, resolved via a users join so the
 * controller can deliver the code.
 */
export async function resendLoginStepUp(
  stepUpId: string
): Promise<{ code: string; expiresIn: number; email: string }> {
  const result = await pool.query<(StepUpRow & { email: string })>(
    `SELECT o.id, o.step_up_id, o.code_hash, o.attempts, o.max_attempts,
            o.expires_at, o.created_at, o.consumed_at, u.email
       FROM login_otps o
       JOIN users u ON u.id = o.user_id
      WHERE o.step_up_id = $1 AND o.consumed_at IS NULL
      ORDER BY o.created_at DESC
      LIMIT 1`,
    [stepUpId]
  );

  const row = result.rows[0];
  if (!row) {
    throw createHttpError(404, "No active step-up found to resend", {
      code: "step_up_not_found",
    });
  }

  // Lineage already exhausted (attempts never reset across resends, so a 20th
  // failed guess on ANY reissued code ends the whole lineage). Burn + reject.
  if (row.attempts >= row.max_attempts) {
    await consumeStepUpRow(row.id);
    throw createHttpError(429, "Too many attempts. Please start the login over.", {
      code: "step_up_exhausted",
    });
  }

  const cooldownMs = config.otp_resend_cooldown_seconds * 1000;
  const elapsedMs = Date.now() - new Date(row.created_at).getTime();
  if (elapsedMs < cooldownMs) {
    const remaining = Math.ceil((cooldownMs - elapsedMs) / 1000);
    throw createHttpError(
      429,
      `Please wait ${remaining}s before requesting a new code`,
      { code: "otp_resend_cooldown" }
    );
  }

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + config.step_up_ttl_minutes * 60 * 1000);
  // Security: refresh created_at on EVERY resend so the cooldown window slides
  // (an attacker cannot turn resends into an unlimited brute-force: at most 1
  // resend per cooldown window). `attempts` is deliberately NOT reset here —
  // resends share the SAME lineage row, so every wrong guess against every
  // reissued code accumulates to the lifetime budget
  // (config.step_up_lifetime_max_attempts). A fresh lineage only starts on a
  // NEW /login, which mints a new row with attempts=0.
  await pool.query(
    `UPDATE login_otps SET code_hash = $1, expires_at = $2, created_at = now()
      WHERE id = $3`,
    [hashOtp(code), expiresAt, row.id]
  );

  return {
    code,
    expiresIn: config.step_up_ttl_minutes * 60,
    email: row.email,
  };
}