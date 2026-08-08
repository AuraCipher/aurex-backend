import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../../../shared/auth/betterAuth";
import { computeDeviceFingerprint } from "../../../../shared/device/deviceFingerprint";
import { sendOtp } from "../../../../shared/config/emailService";
import { verifyLoginStepUp } from "../../../../shared/config/loginOtpService";
import * as AdminStepUpService from "./AdminStepUpService";

/**
 * L9: admin 2FA via a reused login step-up OTP, bound to the current
 * better-auth session.
 *
 * POST /admin/step-up/request — mint a login step-up OTP for the logged-in
 * admin (issueLoginStepUp, reused verbatim) and email the code via the sendOtp
 * seam. The raw code NEVER returns to the API caller (same contract as the
 * login step-up flow).
 */
export const requestStepUp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (typeof req.userId !== "number") {
      return next(createHttpError(401, "Unauthorized: User ID missing."));
    }

    // Same issuance-fingerprint binding as the login step-up: the OTP is bound
    // to THIS device, so verifyStepUp's presented fingerprint must match.
    const fp = computeDeviceFingerprint(req.headers);
    const { stepUpId, code, expiresIn, email } =
      await AdminStepUpService.requestAdminStepUp(req.userId, fp);

    // Fire-and-forget like the login flow: the code is already persisted in
    // login_otps and the resend path exists, so SMTP latency/outage must never
    // block the response.
    void sendOtp(email, code).catch((error) => {
      console.error(
        `[admin-step-up] OTP email failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    });

    res.json({
      success: true,
      stepUpId,
      step_up_id: stepUpId,
      expires_in: expiresIn,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /admin/step-up/verify — consume the emailed code, then mint the
 * session-bound admin_step_ups marker. On success the SAME JWT's session gains
 * admin 2FA for ADMIN_STEP_UP_TTL_MINUTES. Guards:
 *  - the OTP row's user_id MUST equal req.userId (the code is a second factor
 *    for a SPECIFIC admin account) — else 403 admin_step_up_account_mismatch;
 *  - the current better-auth session id is resolved from the Bearer token, so
 *    a code verified from a different session than the one being unlocked
 *    cannot mint a marker for that session;
 *  - the reused verifyLoginStepUp applies fingerprint binding, the lifetime
 *    budget and single-use consumption for free — a second verify with the
 *    same code hits 404 step_up_not_found.
 */
export const verifyStepUp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (typeof req.userId !== "number") {
      return next(createHttpError(401, "Unauthorized: User ID missing."));
    }

    const { stepUpId, code } = (req.body ?? {}) as { stepUpId?: unknown; code?: unknown };
    if (typeof stepUpId !== "string" || typeof code !== "string") {
      return next(createHttpError(400, "stepUpId and code are required"));
    }

    const fp = computeDeviceFingerprint(req.headers);
    const otpUserId = await verifyLoginStepUp(stepUpId, code, fp);

    // An attacker who owns a step-up OTP on their OWN account must not be able
    // to use it to mint an admin marker on a victim session.
    if (otpUserId !== req.userId) {
      return next(
        createHttpError(403, "This verification code is for a different account", {
          code: "admin_step_up_account_mismatch",
        })
      );
    }

    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    const sessionId = session?.session?.id;
    if (!sessionId) {
      return next(createHttpError(401, "No active session found"));
    }

    await AdminStepUpService.recordAdminStepUp(req.userId, sessionId);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};