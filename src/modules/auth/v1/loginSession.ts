import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import { auth } from "../../../shared/auth/betterAuth";
import { pairBetterAuthUser } from "../../../shared/auth/pairBetterAuthUser";
import createHttpError from "http-errors";
import { computeDeviceFingerprint } from "../../../shared/device/deviceFingerprint";
import { clientIp } from "../../../shared/device/requestIp";
import { lookupGeo } from "../../../shared/device/geoService";
import { linkSessionToDevice } from "../../../shared/device/trustedDeviceService";

/** Business-system-of-record user row used by the login/step-up controllers. */
export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  first_login_completed: boolean;
  voice_registered: boolean;
  voice_lock_enabled: boolean;
  is_admin: boolean;
  is_verified: boolean;
  better_auth_user_id: string | null;
  forced_password_reset: boolean;
  pending_review: boolean;
}

export function isLoginApiError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { statusCode?: number; status?: number; code?: string };
  const status = candidate.statusCode ?? candidate.status;
  if (status === 401) return true;
  const code = candidate.code ?? "";
  return ["INVALID_EMAIL_OR_PASSWORD", "UNAUTHORIZED", "INVALID_PASSWORD"].includes(code);
}

/**
 * Mint a real better-auth session for a verified user and respond 200.
 * Shared by loginUser (known/trusted device) and verifyStepUp (post-code
 * upgrade). Legacy users are lazily paired first; the first-login flag is set.
 * The password is read from req.body.password (both flows carry it).
 */
export async function mintSession(
  user: UserRow,
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!user.better_auth_user_id) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const name =
        user.first_name && user.last_name
          ? `${user.first_name} ${user.last_name}`
          : (user.username ?? user.email);
      await pairBetterAuthUser(client, {
        userId: user.id,
        email: user.email,
        passwordHash: user.password_hash,
        name,
      });
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Authenticate via better-auth (uses our bcrypt verify hook).
  // `session` is optional-chained: better-auth ≥1.6 returns { token, user }
  // only, newer releases may surface { session }. The raw token alone is the
  // PK-safe sessions lookup key (see linkSessionToDevice).
  let data: { token?: string | null; session?: { id?: string } };
  try {
    data = await auth.api.signInEmail({
      body: { email: user.email, password: req.body.password as string },
    });
  } catch (error) {
    if (isLoginApiError(error)) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }
    throw error;
  }

  const token = data.token;
  if (!token) {
    return next(createHttpError(401, "Invalid email, username, or password"));
  }

  // Mint-time device→session linkage (M4). BEST-EFFORT: a failure here NEVER
  // blocks the 200 just minted — the helper swallows its own errors and this
  // try/catch adds a second net (mockable rejection in tests). Without a
  // recorded link, revoking this device cannot kill this session — degraded,
  // not fatal.
  try {
    const sessionId = data.session?.id;
    const sessionKey = sessionId ?? token;
    if (sessionKey) {
      // The issuing request's ip/geo are captured here — even though the login
      // controllers also compute them — so this helper is self-contained and
      // works for BOTH flows (known-device login AND step-up verify).
      const ip = clientIp(req);
      await linkSessionToDevice(
        user.id,
        computeDeviceFingerprint(req.headers),
        ip,
        await lookupGeo(ip),
        sessionKey
      );
    }
  } catch (error) {
    console.error(
      `[device-memory] mint-time device→session linkage failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  if (!user.first_login_completed) {
    await pool.query("UPDATE users SET first_login_completed = TRUE WHERE id = $1", [user.id]);
    user.first_login_completed = true;
  }

  res.status(200).json({
    success: true,
    token,
    user: {
      id: user.id,
      username: user.username,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      first_login_completed: user.first_login_completed,
      voice_registered: user.voice_registered,
      voice_lock_enabled: user.voice_lock_enabled,
      is_admin: user.is_admin,
    },
  });
}