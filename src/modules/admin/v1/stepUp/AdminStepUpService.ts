import { pool } from "../../../../shared/db/pool";
import createHttpError from "http-errors";
import { issueLoginStepUp } from "../../../../shared/config/loginOtpService";

/**
 * L9: admin step-up (2FA) marker service.
 *
 * RE-USES the login step-up OTP machinery (issueLoginStepUp in
 * loginOtpService) — there is deliberately NO new OTP mechanism. The login OTP
 * rows already carry single-use, lifetime-budget, device-fingerprint binding
 * and an email seam (sendOtp); the admin layer only adds a session-bound
 * marker so a completed step-up unlocks ADMIN routes (and nothing else).
 */

export interface AdminStepUpRequestResult {
  stepUpId: string;
  code: string;
  expiresIn: number;
  email: string;
}

/**
 * Resolve the admin's email (the sendOtp destination) and mint a fresh login
 * step-up OTP for their account. The OTP remains bound to the issuing device
 * fingerprint — verify presents the SAME fingerprint back.
 */
export const requestAdminStepUp = async (
  userId: number,
  fp: string
): Promise<AdminStepUpRequestResult> => {
  const { rows } = await pool.query<{ email: string }>(
    `SELECT email FROM users WHERE id = $1`,
    [userId]
  );
  const user = rows[0];
  if (!user) {
    throw createHttpError(404, "Admin user not found", {
      code: "admin_user_not_found",
    });
  }

  const { stepUpId, code, expiresIn } = await issueLoginStepUp(userId, fp);
  return { stepUpId, code, expiresIn, email: user.email };
};

/**
 * Record that THIS better-auth session passed admin step-up. Upserts on
 * session_id so re-verifying on the same session refreshes the marker. The TTL
 * is read per-call so operators/tests can tune ADMIN_STEP_UP_TTL_MINUTES
 * without a restart-driven shared config dependency (config.ts is out of
 * scope for the admin module).
 */
export const recordAdminStepUp = async (
  userId: number,
  sessionId: string
): Promise<void> => {
  const ttlMinutes = parseInt(process.env.ADMIN_STEP_UP_TTL_MINUTES || "30", 10);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
  // SQL (upsert on the UNIQUE(session_id) lookup index from migration 037):
  await pool.query(
    `INSERT INTO admin_step_ups (user_id, session_id, verified_at, expires_at)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (session_id)
     DO UPDATE SET verified_at = now(), expires_at = EXCLUDED.expires_at`,
    [userId, sessionId, expiresAt]
  );
};

/** True iff this session has a step-up marker that has not yet expired. */
export const hasActiveAdminStepUp = async (sessionId: string): Promise<boolean> => {
  const { rows } = await pool.query<{ one: number }>(
    // SELECT 1 + expires_at > now() is the whole check — expired rows are left
    // in place (reaped by the upsert refresh or session deletion).
    `SELECT 1 AS one FROM admin_step_ups WHERE session_id = $1 AND expires_at > now() LIMIT 1`,
    [sessionId]
  );
  return rows.length > 0;
};