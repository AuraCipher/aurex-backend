import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import createHttpError, { HttpError } from "http-errors";
import bcrypt from "bcryptjs";
import { config } from "../../../shared/config/config";
import { computeDeviceFingerprint } from "../../../shared/device/deviceFingerprint";
import { clientIp } from "../../../shared/device/requestIp";
import { lookupGeo, GeoLookup } from "../../../shared/device/geoService";
import {
  isImpossibleTravel,
  haversineKm,
} from "../../../shared/device/impossibleTravel";
import {
  findTrustedDevice,
  upsertTrustedDevice,
  findTravelReference,
  issueLoginAlert,
  TrustedDeviceRow,
} from "../../../shared/device/trustedDeviceService";
import { issueLoginStepUp } from "../../../shared/config/loginOtpService";
import { sendOtp, sendNotificationEmail } from "../../../shared/config/emailService";
import { UserRow, mintSession } from "./loginSession";

/**
 * Cost-12 bcrypt hash of a NEVER-used dummy string. When no user matches the
 * login identifier we still run a real bcrypt.compare(password, DUMMY_BCRYPT_HASH)
 * before returning the 401, so the no-user response is indistinguishable (in
 * response time AND status/message) from the wrong-password response — closing
 * the account-presence timing oracle. Matches the app-wide cost-12 scheme
 * (shared/auth/password.ts). The plaintext must never be a real password.
 */
const DUMMY_BCRYPT_HASH =
  "$2b$12$YE2kmb4rITpo84YooAGEruZDqLyhd3bJCSIjbGTqXsVBEuJScPUdO";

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

/** Build the "new sign-in" alert email body, including the "wasn't me" link. */
function buildAlertEmailText(opts: {
  userAgent: string;
  geo: GeoLookup;
  fp: string;
  alertLink: string;
}): string {
  const location =
    opts.geo.city && opts.geo.country
      ? `${opts.geo.city}, ${opts.geo.country}`
      : opts.geo.country ?? "unknown location";
  return [
    `A sign-in from a new device was detected on your Aurex account.`,
    ``,
    `Signed in from: ${opts.userAgent || "unknown browser"}`,
    `Location: ${location}`,
    `Device fingerprint: ${opts.fp}`,
    `Time: ${new Date().toISOString()}`,
    ``,
    `If this was NOT you, click this link NOW to secure your account:`,
    `${opts.alertLink}`,
    ``,
    `This will immediately sign out every device, revoke this sign-in, and lock`,
    `the account for review until contact with support.`,
    ``,
    `If this was you, you can ignore this email.`,
    `We never email you asking for your password.`,
  ].join("\n");
}

/**
 * New-location heuristic for a KNOWN trusted device: fire a notification when the
 * country changed, or both peaks have coordinates and are >100 km apart. GeoIP
 * degraded (all nulls) → no notification (locked decision).
 */
function isNewLocation(device: TrustedDeviceRow, geo: GeoLookup): boolean {
  if (!geo.country && !geo.city) return false;
  if (
    device.last_country !== null &&
    geo.country !== null &&
    device.last_country !== geo.country
  ) {
    return true;
  }
  if (
    geo.lat !== null &&
    geo.lon !== null &&
    device.last_lat !== null &&
    device.last_lon !== null
  ) {
    return haversineKm(device.last_lat, device.last_lon, geo.lat, geo.lon) > 100;
  }
  return false;
}

/** Notifications must never block a successful login (async, logged on failure). */
function fireAndForgetNotification(
  email: string,
  subject: string,
  text: string
): void {
  void sendNotificationEmail(email, subject, text).catch((error) => {
    console.error(
      `[device-memory] notification email failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  });
}

/** Context captured for the device decision. */
interface DeviceContext {
  fp: string;
  ip: string;
  geo: GeoLookup;
}

type DeviceDecision =
  | { kind: "proceed"; ctx: DeviceContext; device: TrustedDeviceRow }
  | { kind: "step_up"; ctx: DeviceContext }
  | { kind: "block"; error: HttpError };

/**
 * The device/location decision tree. Runs AFTER the password + is_verified gates
 * and BEFORE any session is minted. Rules (locked):
 *  - revoked device        → treated as an UNKNOWN device: step-up again (a
 *    successful verify re-promotes the same row). Per spec, revoking a device
 *    "forces that device to go through unknown-device step-up again" — never a
 *    hard block that would lock the owner out of their own browser.
 *  - new device + impossible travel → lock the account (forced_password_reset)
 *    and 403 impossible_travel
 *  - new device (else)     → step-up: issue a login OTP, return 202
 *  - known trusted device  → always allowed; login proceeds (upsert + optional
 *    new-location notification happen after the session is minted)
 */
async function evaluateDevice(
  user: UserRow,
  req: Request
): Promise<DeviceDecision> {
  const fp = computeDeviceFingerprint(req.headers);
  const ip = clientIp(req);
  const geo = await lookupGeo(ip);
  const ctx: DeviceContext = { fp, ip, geo };

  let device = await findTrustedDevice(user.id, fp);

  if (device && device.trust_status === "revoked") {
    // Revoked == unknown for decision purposes: fall through to the new-device
    // branch so the next login mints a step-up OTP, and a successful verify
    // re-promotes the SAME row (upsertTrustedDevice). Row kept for travel history.
    device = null;
  }

  if (!device) {
    // New device. Impossible-travel only applies when (a) current geo is known
    // and (b) some other trusted device row carries coordinates to compare.
    if (geo.lat !== null && geo.lon !== null) {
      const reference = await findTravelReference(user.id);
      if (reference) {
        const impossible = isImpossibleTravel({
          lastLat: reference.lastLat,
          lastLon: reference.lastLon,
          lastSeenAt: reference.lastSeenAt,
          curLat: geo.lat,
          curLon: geo.lon,
        });
        if (impossible) {
          // Lock the account IN THE SAME step as blocking so a later login can't
          // dodge the flag by spoofing headers/device. Deliberately no
          // self-service reset; support clears the flag after resetting the
          // password (section D).
          await pool.query(
            "UPDATE users SET forced_password_reset = TRUE WHERE id = $1",
            [user.id]
          );
          fireAndForgetNotification(
            user.email,
            "Security alert: blocked sign-in on your Aurex account",
            [
              `A sign-in from a physically impossible location was blocked on your Aurex account.`,
              `Time: ${new Date().toISOString()}`,
              `Device fingerprint: ${fp}`,
              `If this was not you, your password may be compromised — contact support immediately.`,
            ].join("\n")
          );
          return {
            kind: "block",
            error: createHttpError(
              403,
              "This login was blocked for security. Contact support or reset your password.",
              { code: "impossible_travel" }
            ),
          };
        }
      }
    }
    return { kind: "step_up", ctx };
  }

  return { kind: "proceed", ctx, device };
}

/**
 * Step-up response for a genuinely new device: mint a login_otps row, email the
 * code (sendOtp) and the trust-link alert (sendNotificationEmail), then 202 with
 * the step_up_id — NO token, NO session.
 */
async function handleStepUp(
  user: UserRow,
  ctx: DeviceContext,
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // The issuance fingerprint is bound to the OTP row (M2): a verify from any
  // OTHER device is rejected (step_up_device_mismatch), so a stolen code cannot
  // mint a trusted_devices row for an attacker-chosen fingerprint.
  const { stepUpId, code, expiresIn } = await issueLoginStepUp(user.id, ctx.fp);

  // Fire-and-forget the OTP email: the code is ALREADY persisted in login_otps
  // and the resend endpoint is the recovery path, so SMTP latency/outage must
  // never block the 202 (email delivery is a delivery concern, not the auth
  // decision). Same principle as the new-location notification.
  void sendOtp(user.email, code).catch((error) => {
    console.error(
      `[device-memory] step-up OTP email failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  });

  // Best-effort "wasn't me" alert token: a failure here must NOT break the
  // step-up (the user still got the code; they just lack the revoke link).
  let trustLinkSent = false;
  try {
    const rawToken = await issueLoginAlert(user.id, ctx.fp);
    const alertLink = `${config.backend_public_base_url}/api/v1/auth/login/alert?token=${rawToken}&device=${encodeURIComponent(ctx.fp)}`;
    const userAgent =
      typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
    const text = buildAlertEmailText({
      userAgent,
      geo: ctx.geo,
      fp: ctx.fp,
      alertLink,
    });
    fireAndForgetNotification(
      user.email,
      "New device signed in to your Aurex account",
      text
    );
    trustLinkSent = true;
  } catch (tokenError) {
    console.error(
      `[device-memory] alert-token issuance failed (step-up continues): ${
        tokenError instanceof Error ? tokenError.message : String(tokenError)
      }`
    );
  }

  res.status(202).json({
    success: true,
    login_step_up_required: true,
    code: "login_step_up_required",
    stepUpId,
    step_up_id: stepUpId,
    expires_in: expiresIn,
    device_fingerprint: ctx.fp,
    trust_link_sent: trustLinkSent,
    sent_to: maskEmail(user.email),
  });
}

const loginUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { identifier, password } = req.body;

    // Username matching is case-insensitive, backed by the functional UNIQUE
    // index users_username_lower_key (migration 038) — so `JohnDoe` and
    // `johndoe` are the same account and this can still match at most one row.
    // TODO: email matching stays byte-exact here; emails are stored lowercase at
    // registration, so a mixed-case email entry fails to match. Out of scope.
    const query = `SELECT id, username, email, password_hash, first_name, last_name,
                   first_login_completed, voice_registered, voice_lock_enabled, is_admin,
                   is_verified, better_auth_user_id, forced_password_reset
                   FROM users WHERE email = $1 OR LOWER(username) = LOWER($1)`;

    const result = await pool.query<UserRow>(query, [identifier]);
    const user = result.rows[0];

    if (!user) {
      // Timing equalizer: burn a real cost-12 bcrypt.compare against the dummy
      // hash so a non-existent account returns the SAME 401 in the SAME time as
      // a wrong-password attempt (an early return here would let an attacker
      // distinguish "no such account" by response latency). The result is
      // discarded — the 401 is unconditional for the unknown identifier.
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    // Blocked-until-verified: unverified accounts may not log in. They must
    // complete /verify-email first (code: email_not_verified).
    if (!user.is_verified) {
      return next(
        createHttpError(
          403,
          "Please verify your email before logging in",
          { code: "email_not_verified" }
        )
      );
    }

    // Account lockdown gate (set by impossible-travel OR the "wasn't me" alert).
    // When set, NO device or spoofed header can bypass — support must clear the
    // flag. Distinct code (account_locked) so clients can tell a lockdown from
    // an impossible-travel block at this request.
    if (user.forced_password_reset) {
      return next(
        createHttpError(
          403,
          "Account locked for security review — contact support to reset your password.",
          { code: "account_locked" }
        )
      );
    }

    // Device/location memory gate. Total override allowed via
    // LOGIN_DEVICE_MEMORY_ENABLED=0 (flat legacy login).
    if (!config.login_device_memory_enabled) {
      return mintSession(user, req, res, next);
    }

    const decision = await evaluateDevice(user, req);

    if (decision.kind === "block") {
      return next(decision.error);
    }

    if (decision.kind === "step_up") {
      return handleStepUp(user, decision.ctx, req, res, next);
    }

    // Known trusted device → allow login, then refresh the device row and send
    // the (non-blocking) new-location notification if the geo moved.
    await mintSession(user, req, res, next);

    // Post-session bookkeeping. The 200 is already flushed at this point, so a
    // bookkeeping failure is logged and never re-enters next(err) (which would
    // try to send a second response). A failed device refresh simply forces a
    // re-verify on the next login — degraded, not broken.
    try {
      await upsertTrustedDevice(
        user.id,
        decision.ctx.fp,
        decision.ctx.ip,
        decision.ctx.geo
      );

      if (isNewLocation(decision.device, decision.ctx.geo)) {
        const userAgent =
          typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
        const alertLink = `${config.backend_public_base_url}/api/v1/auth/login/alert?token=${await issueLoginAlert(
          user.id,
          decision.ctx.fp
        )}&device=${encodeURIComponent(decision.ctx.fp)}`;
        fireAndForgetNotification(
          user.email,
          "Sign-in from a new location on your Aurex account",
          buildAlertEmailText({
            userAgent,
            geo: decision.ctx.geo,
            fp: decision.ctx.fp,
            alertLink,
          })
        );
      }
    } catch (bookkeepingError) {
      console.error(
        `[device-memory] device bookkeeping failed: ${
          bookkeepingError instanceof Error ? bookkeepingError.message : String(bookkeepingError)
        }`
      );
    }
  } catch (error) {
    next(error);
  }
};

export { loginUser };