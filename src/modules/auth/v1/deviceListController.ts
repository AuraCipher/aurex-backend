import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  listDevices,
  revokeDevice,
  getAlertToken,
  processWasNotMeAlert,
  AlertTokenRow,
} from "../../../shared/device/trustedDeviceService";
import { logEvent } from "../../../shared/activity-log/service";

/**
 * GET /devices — list the current user's trusted devices. Only non-sensitive
 * fields are returned (city/country/status/timestamps); raw IP and ASN stay in
 * the database (privacy).
 */
const listDevicesController = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId as number;
    const devices = await listDevices(userId);
    res.json({ success: true, devices });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /devices/:id — revoke a device the owner manages. Soft-revokes (keeps
 * the row for impossible-travel history) and only the owner's own row is
 * affected.
 */
const deleteDeviceController = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId as number;
    const rawId = typeof req.params.id === "string" ? req.params.id : "";
    const deviceId = Number.parseInt(rawId, 10);
    if (!Number.isInteger(deviceId) || deviceId <= 0) {
      void logEvent({
        userId,
        eventType: "device.revoked",
        category: "device",
        outcome: "failure",
        metadata: { deviceId: rawId },
      });
      return next(createHttpError(400, "Invalid device id", { code: "device_not_found" }));
    }
    const revoked = await revokeDevice(userId, deviceId);
    if (!revoked) {
      void logEvent({
        userId,
        eventType: "device.revoked",
        category: "device",
        outcome: "failure",
        metadata: { deviceId },
      });
      return next(createHttpError(404, "Device not found", { code: "device_not_found" }));
    }
    void logEvent({
      userId,
      eventType: "device.revoked",
      category: "device",
      outcome: "success",
      metadata: { deviceId },
    });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

/**
 * The "this wasn't me" alert flow — now TWO STEP by design. The alert email
 * carries a GET link (GET /login/alert) that ONLY VALIDATES the token; the
 * destructive revoke-all is a separate POST (POST /login/alert/confirm) that
 * runs the same validation again with the raw token as a request BODY value.
 *
 * Why: a single GET that executed the revoke-all from the URL was a one-click
 * prefetchable, log-able, history-persisted state change. Splitting it mirrors
 * the proven recover/validate + recover/consume pattern in this codebase.
 *
 * GET  /login/alert?token=&device=  → validate, return requires_confirmation
 * POST /login/alert/confirm {token, device} → validate, THEN processWasNotMeAlert
 */

/**
 * Shared validation for both steps. Returns the resolved alert row, or routes an
 * error through `next` and returns null. Enforces, in order: presence of token +
 * device, known token, unconsumed (single-use), unexpired, and bound to exactly
 * the fingerprint it was issued for. The error codes/messages are preserved from
 * the original single-GET implementation (alert_token_invalid / _used / _expired).
 */
const resolveAlertToken = async (
  rawToken: string,
  fp: string,
  next: NextFunction
): Promise<AlertTokenRow | null> => {
  if (!rawToken || !fp) {
    void logEvent({
      userId: null,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "failure",
      metadata: { device_fingerprint: fp },
    });
    next(
      createHttpError(400, "Invalid alert token link", { code: "alert_token_invalid" })
    );
    return null;
  }

  const row = await getAlertToken(rawToken);
  if (!row) {
    void logEvent({
      userId: null,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "failure",
      metadata: { device_fingerprint: fp },
    });
    next(
      createHttpError(404, "Alert token not found", { code: "alert_token_invalid" })
    );
    return null;
  }

  // Single-use: a consumed token may not re-secure.
  if (row.consumed_at) {
    // Flag: semantic stretch — failure logged under security.alert_confirmed
    // because no failure-side alert type exists in the 45-type vocabulary.
    void logEvent({
      userId: row.user_id,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "failure",
      metadata: { device_fingerprint: fp },
    });
    next(
      createHttpError(409, "This alert token has already been used", {
        code: "alert_token_used",
      })
    );
    return null;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    void logEvent({
      userId: row.user_id,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "failure",
      metadata: { device_fingerprint: fp },
    });
    next(
      createHttpError(400, "This alert token has expired", { code: "alert_token_expired" })
    );
    return null;
  }

  if (row.device_fingerprint !== fp) {
    void logEvent({
      userId: row.user_id,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "failure",
      metadata: { device_fingerprint: fp },
    });
    next(
      createHttpError(400, "Alert token does not match this device", {
        code: "alert_token_invalid",
      })
    );
    return null;
  }

  return row;
};

/**
 * GET /login/alert?token=<rawToken>&device=<fingerprint> — VALIDATION ONLY.
 * OPEN (no session): the raw token is the bearer credential. Side-effect-free:
 * it proves the emailed link is usable and returns requires_confirmation, but
 * does NOT revoke anything. Email clients / prefetchers can hit this URL safely.
 */
const validateAlert = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token : "";
    const fp = typeof req.query.device === "string" ? req.query.device : "";

    const row = await resolveAlertToken(rawToken, fp, next);
    if (!row) return;

    res.json({
      success: true,
      requires_confirmation: true,
      message:
        "This sign-in alert is valid. Confirm it to lock the account and revoke all sessions.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /login/alert/confirm — { token, device }. The token is now a request BODY
 * value, never a state-changing URL. Runs the SAME validation, then executes the
 * atomic revoke-all: revoke every better-auth session, revoke the offending
 * device (row kept for travel history), flag the account for a forced password
 * reset (login lockdown until support resets + clears), and consume the token
 * (single-use).
 */
const confirmAlert = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawToken = typeof req.body.token === "string" ? req.body.token : "";
    const fp = typeof req.body.device === "string" ? req.body.device : "";

    const row = await resolveAlertToken(rawToken, fp, next);
    if (!row) return;

    await processWasNotMeAlert(row.user_id, fp, row.id);

    void logEvent({
      userId: row.user_id,
      eventType: "security.alert_confirmed",
      category: "security",
      outcome: "success",
      metadata: { device_fingerprint: fp },
    });
    void logEvent({
      userId: row.user_id,
      eventType: "device.revoked_all",
      category: "device",
      outcome: "success",
      metadata: { device_fingerprint: fp },
    });

    res.json({
      success: true,
      account_secured: true,
      message:
        "Your account has been locked for security review. All sign-ins were revoked. Contact support to reset your password and restore access.",
    });
  } catch (error) {
    next(error);
  }
};

export { listDevicesController, deleteDeviceController, validateAlert, confirmAlert };