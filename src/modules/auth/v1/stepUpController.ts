import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import createHttpError from "http-errors";
import bcrypt from "bcryptjs";
import { computeDeviceFingerprint } from "../../../shared/device/deviceFingerprint";
import { clientIp } from "../../../shared/device/requestIp";
import { geoip } from "../microservices";
import { upsertTrustedDevice, removeTrustedDevice } from "../../../shared/device/trustedDeviceService";
import { verifyLoginStepUp, resendLoginStepUp } from "../../../shared/config/loginOtpService";
import { sendOtp } from "../../../shared/config/emailService";
import { UserRow, mintSession } from "./loginSession";
import { logEvent } from "../../../shared/activity-log/service";

/** `t***@example.com` — enough to confirm which account received the code. */
function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at);
  const shown = local.slice(0, Math.min(2, local.length));
  const stars = "*".repeat(Math.max(local.length - shown.length, 1));
  return `${shown}${stars}${domain}`;
}

/**
 * Step-up login verification.
 *
 * The client received a `stepUpId` (and the 6-digit code by email) when the
 * unknown device tried /login. Verifying the code here (a) consumes the login
 * OTP, (b) upgrades the device fingerprint to a `trusted_devices` row, and (c)
 * then mints the real session — the audit-confirmed pattern is to re-select the
 * user, re-check the bcrypt hash, and call auth.api.signInEmail for the token.
 */
const verifyStepUp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { stepUpId, code, identifier, password } = req.body;

    // Compute the device fingerprint ONCE, up front (M2): verifyLoginStepUp
    // compares it against the fingerprint of the device that ISSUED the code
    // (rejecting a mismatch with step_up_device_mismatch), and on success the
    // SAME value — not a freshly recomputed guess — becomes the trusted_devices
    // fingerprint. An attacker holding a valid code can no longer submit
    // arbitrary headers to mint a trusted row for a fingerprint of their choice.
    const fp = computeDeviceFingerprint(req.headers);

    // 1. Verify + consume the step-up OTP (single-use). The OTP row is minted
    //    for a SPECIFIC account — its user_id is returned and MUST match the
    //    account being logged in. Otherwise an attacker who owns a step-up on
    //    their own account could use it to log in as the victim (the emailed
    //    code was never sent to the victim's inbox).
    const otpUserId = await verifyLoginStepUp(stepUpId, code, fp);

    // 2. Re-select and re-verify the credentials on THIS request (never trust
    //    the login request's earlier verification — this is a new request).
    // Case-insensitive username match, identical to the loginUser lookup this
    // re-verifies (users_username_lower_key, migration 038).
    const result = await pool.query<UserRow>(
      `SELECT id, username, email, password_hash, first_name, last_name,
              first_login_completed, voice_registered, voice_lock_enabled, is_admin,
              is_verified, better_auth_user_id, forced_password_reset
         FROM users WHERE email = $1 OR LOWER(username) = LOWER($1)`,
      [identifier]
    );
    const user = result.rows[0];
    if (!user) {
      void logEvent({
        userId: null,
        eventType: "login.failure_account_not_found",
        category: "login",
        outcome: "failure",
        metadata: { identifier },
      });
      return next(createHttpError(401, "Invalid email, username, or password"));
    }
    // The step-up OTP is bound to ONE account. A mismatch means the requester
    // is trying to use their own code to sign in as someone else — reject.
    if (user.id !== otpUserId) {
      void logEvent({
        userId: otpUserId,
        eventType: "login.blocked",
        category: "login",
        outcome: "blocked",
        metadata: { identifier },
      });
      return next(createHttpError(403, "This verification code is for a different account", {
        code: "step_up_account_mismatch",
      }));
    }
    if (!user.is_verified) {
      void logEvent({
        userId: user.id,
        eventType: "login.blocked",
        category: "login",
        outcome: "blocked",
        metadata: {},
      });
      return next(
        createHttpError(403, "Please verify your email before logging in", {
          code: "email_not_verified",
        })
      );
    }
    if (user.forced_password_reset) {
      void logEvent({
        userId: user.id,
        eventType: "login.failure_locked",
        category: "login",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(
          403,
          "Account locked for security review — contact support to reset your password.",
          { code: "account_locked" }
        )
      );
    }
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      void logEvent({
        userId: user.id,
        eventType: "login.failure_bad_password",
        category: "login",
        outcome: "failure",
        metadata: { identifier },
      });
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    // 3. Honor the client's trust choice: with trustDevice true, record the
    //    device as trusted (the moment the unproven fingerprint earns trust)
    //    with the current IP/geo. The fp is the one already verified against
    //    the issuance value above — NOT a fresh guess. With trustDevice false
    //    (or absent), no trusted row is created — and any PREVIOUS trust for
    //    this fingerprint is dropped, so the next login asks for step-up again.
    //    The session succeeds either way.
    const trustDevice = req.body.trustDevice === true || req.body.trustDevice === "true";
    if (trustDevice) {
      const ip = clientIp(req);
      const geo = await geoip.lookup(ip);
      await upsertTrustedDevice(user.id, fp, ip, geo);
      void logEvent({
        userId: user.id,
        eventType: "device.registered",
        category: "device",
        outcome: "success",
        metadata: {
          device_fingerprint: fp,
          geoCity: geo.city,
          geoCountry: geo.country,
        },
      });
    } else {
      await removeTrustedDevice(user.id, fp);
    }

    // 4. Mint the real session (200 token + user).
    await mintSession(user, req, res, next);
    void logEvent({
      userId: user.id,
      eventType: "login.success",
      category: "login",
      outcome: "success",
      metadata: { device_fingerprint: fp },
    });
    return;
  } catch (error) {
    const err = error as { code?: string };
    if (err?.code === "step_up_device_mismatch") {
      void logEvent({
        userId: null,
        eventType: "login.blocked",
        category: "login",
        outcome: "blocked",
        metadata: {},
      });
    } else if (err?.code === "step_up_exhausted") {
      // Best-effort user_id resolution (single indexed SELECT) for the
      // rate-limit event; never blocks the error path.
      let resolvedUserId: number | null = null;
      const rawIdentifier =
        (req.body as { identifier?: unknown } | undefined)?.identifier;
      if (typeof rawIdentifier === "string" && rawIdentifier.trim()) {
        try {
          const idResult = await pool.query<{ id: number }>(
            `SELECT id FROM users WHERE email = $1 OR LOWER(username) = LOWER($1)`,
            [rawIdentifier]
          );
          resolvedUserId = idResult.rows[0]?.id ?? null;
        } catch {
          resolvedUserId = null;
        }
      }
      void logEvent({
        userId: resolvedUserId,
        eventType: "login.rate_limited",
        category: "login",
        outcome: "blocked",
        metadata: {},
      });
    }
    next(error);
  }
};

/**
 * Reissue the step-up code for an already-active step. Honors the resend
 * cooldown; returns 404 step_up_not_found when no pending step exists.
 */
const resendStepUp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { stepUpId } = req.body;
    const { code, email } = await resendLoginStepUp(stepUpId);
    await sendOtp(email, code);
    void logEvent({
      userId: null,
      eventType: "otp.email_send_attempted",
      category: "otp",
      outcome: "attempt",
      // TODO: step-up resend user_id unavailable without service change
      metadata: { maskedEmail: maskEmail(email) },
    });
    res.json({ success: true, message: "Verification code sent" });
  } catch (error) {
    next(error);
  }
};

export { verifyStepUp, resendStepUp };