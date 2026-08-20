import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import createHttpError from "http-errors";
import { pool } from "../../../shared/db/pool";
import { config } from "../../../shared/config/config";
import { sendNotificationEmail } from "../../../shared/config/emailService";
import {
  requestRecoveryToken,
  getRecoveryToken,
  consumeRecoveryToken,
} from "./recoveryService";
import { logEvent } from "../../../shared/activity-log/service";

/**
 * Self-service password recovery for `forced_password_reset` (H4/Chain 3).
 *
 * The lock is set by impossible-travel or the "wasn't me" alert — both
 * triggerable by an attacker who KNOWS the victim password. The recovery token
 * is the boundary raiser: it is emailed ONLY to the account's verified inbox,
 * so consuming it requires inbox ownership, which is strictly harder than
 * knowing the password. Consuming resets the password, clears the flag, revokes
 * ALL sessions, and burns the token — all in ONE transaction.
 */

/** Same normalization semantics as registrationSessionService.normalizeEmail. */
function normalizeLookupIdentifier(identifier: string): string {
  return identifier.trim().toLowerCase();
}

/** Notifications must never block the neutral 200 (async, logged on failure). */
function fireAndForgetRecoveryEmail(
  email: string,
  subject: string,
  text: string
): void {
  void sendNotificationEmail(email, subject, text).catch((error) => {
    console.error(
      `[recovery] recovery email failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  });
}

function buildRecoveryEmailText(opts: {
  rawToken: string;
  ttlMinutes: number;
  recoveryLink: string;
}): string {
  return [
    `Your Aurex account was locked for security review.`,
    ``,
    `This happens when a sign-in from an unfamiliar location was blocked, or when`,
    `you (or someone who knows your password) reported a sign-in as "not me".`,
    ``,
    `Only the owner of this email inbox can unlock the account. Your one-time`,
    `password-reset token is:`,
    ``,
    `${opts.rawToken}`,
    ``,
    `It expires in ${opts.ttlMinutes} minutes, can be used exactly once, and will`,
    `sign out every device. Use the Aurex app with this link:`,
    ``,
    `${opts.recoveryLink}`,
    ``,
    `If this was not you, do not share this token with anyone and contact support.`,
    `We will never email you asking for your password.`,
  ].join("\n");
}

/**
 * POST /recover/request — the ONLY way a locked owner starts a reset.
 *
 * Neutral-by-design: this handler ALWAYS returns `200 { success:true }` with the
 * same message for an unknown identifier, an unlocked account, a locked-but-
 * unverified account, and a locked+verified account (the only case that mails).
 * The identical response double-doses the 3/hr-identifier limiter to close
 * account enumeration, and the fire-and-forget email never blocks the 200.
 */
const requestRecovery = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawIdentifier =
      typeof req.body.identifier === "string" ? req.body.identifier : "";
    // An @-bearing identifier is an email (trim + lowercase to match storage);
    // otherwise treat it as a username, which is trimmed but keeps its case —
    // the SQL below compares it case-insensitively. Mirrors the login lookup.
    const lookup = rawIdentifier.includes("@")
      ? normalizeLookupIdentifier(rawIdentifier)
      : rawIdentifier.trim();

    const result = await pool.query<{
      id: number;
      email: string;
      is_verified: boolean;
      forced_password_reset: boolean;
    }>(
      `SELECT id, email, is_verified, forced_password_reset
         FROM users
        WHERE email = $1 OR LOWER(username) = LOWER($1)
        LIMIT 1`,
      [lookup]
    );
    const user = result.rows[0];

    // Issue the token ONLY for an existing, email-verified, security-locked
    // account. Every other state falls through to the same neutral response.
    if (user && user.is_verified && user.forced_password_reset) {
      try {
        const rawToken = await requestRecoveryToken(user.id);
        const recoveryLink = `${config.backend_public_base_url}/api/v1/auth/recover/validate?token=${rawToken}`;
        fireAndForgetRecoveryEmail(
          user.email,
          "Reset your Aurex password",
          buildRecoveryEmailText({
            rawToken,
            ttlMinutes: config.recovery_ttl_minutes,
            recoveryLink,
          })
        );
        void logEvent({
          userId: user.id,
          eventType: "recovery.requested",
          category: "recovery",
          outcome: "success",
          metadata: {},
        });
      } catch (tokenError) {
        // The INSERT failed — nothing was issued, so NO email (a link that
        // doesn't resolve would be worse than none). The 200 stays neutral.
        console.error(
          `[recovery] token issuance failed (requester still gets neutral 200): ${
            tokenError instanceof Error ? tokenError.message : String(tokenError)
          }`
        );
      }
    }

    // TODO: deliberately no logEvent on neutral 200 — enumeration oracle. The
    // identical response for unknown/unlocked/unverified/issued accounts must
    // not be distinguishable by activity-log side effects.
    res.json({
      success: true,
      message:
        "If this account is locked for security review, a reset link has been sent to the account's email address.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /recover/validate?token=<raw> — validation ONLY, never consumes. Tells a
 * client whether the emailed link is still usable before asking for a new
 * password. Proof-of-possession of the 256-bit raw token is the whole guard,
 * and the endpoint is rate-limited (recoverValidateLimiter).
 */
const validateRecovery = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token : "";

    const row = rawToken ? await getRecoveryToken(rawToken) : null;
    if (!row) {
      void logEvent({
        userId: null,
        eventType: "recovery.code_verified",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "This recovery link is not valid.", {
          code: "recovery_token_invalid",
        })
      );
    }
    if (row.consumed_at) {
      void logEvent({
        userId: row.user_id,
        eventType: "recovery.code_verified",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "This recovery link has already been used.", {
          code: "recovery_token_used",
        })
      );
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      void logEvent({
        userId: row.user_id,
        eventType: "recovery.code_verified",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "This recovery link has expired.", {
          code: "recovery_token_expired",
        })
      );
    }

    void logEvent({
      userId: row.user_id,
      eventType: "recovery.code_verified",
      category: "recovery",
      outcome: "success",
      metadata: {},
    });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /recover/consume — { token, newPassword }. The token is the credential
 * (no current password), so the OTPResetter proof is "I hold the raw token from
 * the inbox". In ONE transaction: rotate BOTH password stores, clear
 * forced_password_reset, DELETE every better-auth session (revoke-all, the
 * processWasNotMeAlert pattern), and consume the token (single-use, atomic CAS).
 *
 * bcrypt is run BEFORE the transaction so cost-12 hashing (~250ms) never holds
 * a connection; every failure path ROLLBACKs.
 */
const consumeRecovery = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawToken = typeof req.body.token === "string" ? req.body.token : "";
    const newPassword = typeof req.body.newPassword === "string" ? req.body.newPassword : "";

    // Defense-in-depth beyond the validator: same floor as /change-password.
    if (newPassword.length < 8) {
      return next(createHttpError(400, "Password must be at least 8 characters"));
    }

    const row = await getRecoveryToken(rawToken);
    if (!row) {
      void logEvent({
        userId: null,
        eventType: "recovery.failed",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "Recovery token is not valid.", {
          code: "recovery_token_invalid",
        })
      );
    }
    if (row.consumed_at) {
      void logEvent({
        userId: row.user_id,
        eventType: "recovery.failed",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "This recovery link has already been used.", {
          code: "recovery_token_used",
        })
      );
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      void logEvent({
        userId: row.user_id,
        eventType: "recovery.failed",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      });
      return next(
        createHttpError(403, "This recovery link has expired.", {
          code: "recovery_token_expired",
        })
      );
    }

    // Hash OUTSIDE the transaction (cost-12 is ~250ms; don't hold a connection).
    const newHash = await bcrypt.hash(newPassword, 12);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // The token row carries the business user id; the user must still exist
      // (a user deleted after issuance → UPDATE rowCount 0 → rollback).
      const userUpdate = await client.query(
        `UPDATE users
            SET password_hash = $1, forced_password_reset = FALSE, updated_at = NOW()
          WHERE id = $2`,
        [newHash, row.user_id]
      );

      if ((userUpdate.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        void logEvent({
          userId: row.user_id,
          eventType: "recovery.failed",
          category: "recovery",
          outcome: "failure",
          metadata: {},
        });
        return next(
          createHttpError(403, "Recovery token is not valid.", {
            code: "recovery_token_invalid",
          })
        );
      }

      await client.query(
        `UPDATE betteraccounts
            SET "password" = $1
          WHERE "providerId" = 'credential'
            AND "userId" = (SELECT better_auth_user_id FROM users WHERE id = $2)`,
        [newHash, row.user_id]
      );

      // Revoke ALL sessions (the processWasNotMeAlert pattern) — the reset must
      // kill the attacker's live sessions, not just change the password.
      await client.query(
        `DELETE FROM sessions
          WHERE "userId" = (SELECT better_auth_user_id FROM users WHERE id = $1)`,
        [row.user_id]
      );

      // Single-use CAS inside the tx: a zero rowCount means a concurrent consume
      // already claimed the token — rollback the whole reset.
      const consumed = await consumeRecoveryToken(client, row.id);
      if (!consumed) {
        await client.query("ROLLBACK");
        void logEvent({
          userId: row.user_id,
          eventType: "recovery.failed",
          category: "recovery",
          outcome: "failure",
          metadata: {},
        });
        return next(
          createHttpError(403, "This recovery link has already been used.", {
            code: "recovery_token_used",
          })
        );
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    void logEvent({
      userId: row.user_id,
      eventType: "recovery.consumed",
      category: "recovery",
      outcome: "success",
      metadata: {},
    });
    void logEvent({
      userId: row.user_id,
      eventType: "device.revoked_all",
      category: "device",
      outcome: "success",
      metadata: {},
    });

    res.json({
      success: true,
      message: "Password reset successfully. You can now sign in with your new password.",
    });
  } catch (error) {
    next(error);
  }
};

export { requestRecovery, validateRecovery, consumeRecovery };