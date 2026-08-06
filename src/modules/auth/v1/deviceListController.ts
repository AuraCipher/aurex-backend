import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  listDevices,
  revokeDevice,
  getAlertToken,
  processWasNotMeAlert,
} from "../../../shared/device/trustedDeviceService";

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
      return next(createHttpError(400, "Invalid device id", { code: "device_not_found" }));
    }
    const revoked = await revokeDevice(userId, deviceId);
    if (!revoked) {
      return next(createHttpError(404, "Device not found", { code: "device_not_found" }));
    }
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /login/alert?token=<rawToken>&device=<fingerprint> — the "this wasn't me"
 * link from the new-sign-in alert email. OPEN (no session): the raw token is the
 * bearer credential. Single-use, time-limited, bound to exactly the fingerprint
 * it was issued for. Verifying here IMMEDIATELY revokes every better-auth
 * session for the account, revokes the offending device, and flags the account
 * for a forced password reset (login lockdown until support resets + clears).
 */
const alertWasNotMeController = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token : "";
    const fp = typeof req.query.device === "string" ? req.query.device : "";

    if (!rawToken || !fp) {
      return next(
        createHttpError(400, "Invalid alert token link", { code: "alert_token_invalid" })
      );
    }

    const row = await getAlertToken(rawToken);
    if (!row) {
      return next(
        createHttpError(404, "Alert token not found", { code: "alert_token_invalid" })
      );
    }

    // Single-use: a consumed token may not re-secure.
    if (row.consumed_at) {
      return next(
        createHttpError(409, "This alert token has already been used", {
          code: "alert_token_used",
        })
      );
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      return next(
        createHttpError(400, "This alert token has expired", { code: "alert_token_expired" })
      );
    }

    if (row.device_fingerprint !== fp) {
      return next(
        createHttpError(400, "Alert token does not match this device", {
          code: "alert_token_invalid",
        })
      );
    }

    // Atomic: revoke ALL sessions + revoke the device + flag the account for a
    // forced password reset + consume the token (single-use).
    await processWasNotMeAlert(row.user_id, fp, row.id);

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

export { listDevicesController, deleteDeviceController, alertWasNotMeController };