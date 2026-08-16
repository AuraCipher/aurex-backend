import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import createHttpError from "http-errors";
import bcrypt from "bcryptjs";
import { computeDeviceFingerprint } from "../../../shared/device/deviceFingerprint";
import { clientIp } from "../../../shared/device/requestIp";
import { lookupGeo } from "../../../shared/device/geoService";
import { upsertTrustedDevice, removeTrustedDevice } from "../../../shared/device/trustedDeviceService";
import { verifyLoginStepUp, resendLoginStepUp } from "../../../shared/config/loginOtpService";
import { sendOtp } from "../../../shared/config/emailService";
import { UserRow, mintSession } from "./loginSession";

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
      return next(createHttpError(401, "Invalid email, username, or password"));
    }
    // The step-up OTP is bound to ONE account. A mismatch means the requester
    // is trying to use their own code to sign in as someone else — reject.
    if (user.id !== otpUserId) {
      return next(createHttpError(403, "This verification code is for a different account", {
        code: "step_up_account_mismatch",
      }));
    }
    if (!user.is_verified) {
      return next(
        createHttpError(403, "Please verify your email before logging in", {
          code: "email_not_verified",
        })
      );
    }
    if (user.forced_password_reset) {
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
      const geo = await lookupGeo(ip);
      await upsertTrustedDevice(user.id, fp, ip, geo);
    } else {
      await removeTrustedDevice(user.id, fp);
    }

    // 4. Mint the real session (200 token + user).
    return mintSession(user, req, res, next);
  } catch (error) {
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
    res.json({ success: true, message: "Verification code sent" });
  } catch (error) {
    next(error);
  }
};

export { verifyStepUp, resendStepUp };