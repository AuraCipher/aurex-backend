import crypto from "crypto";
import createHttpError from "http-errors";
import { pool } from "../../../shared/db/pool";
import { config } from "../../../shared/config/config";
import { pairBetterAuthUser } from "../../../shared/auth/pairBetterAuthUser";
import { NO_SIGNAL_FINGERPRINT } from "../../../shared/device/deviceFingerprint";

/**
 * Phase B 7-step registration session service.
 *
 * The registration flow collects data incrementally across 7 requests keyed by
 * `registration_session_id`. No `users` row exists until step 7 finalize, so
 * this service owns the intermediate state held in `registration_sessions`
 * (plus session-keyed OTPs in `registration_otps` via registrationOtpService).
 *
 * `current_step` holds the NEXT step expected (1..7; step 1 is email entry).
 * Every session-bearing endpoint requires the session to be at its expected
 * step before proceeding — enforcing ordering and resumability — and every
 * successful step refreshes the sliding `expires_at` window.
 */

/** The columns we read/write for a registration session. */
export interface RegistrationSessionRow {
  id: string;
  email: string;
  email_verified: boolean;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  date_of_birth: Date | null;
  password_hash: string | null;
  phone_number: string | null;
  phone_verified: boolean;
  accepted_terms: boolean;
  terms_accepted_at: Date | null;
  current_step: number;
  status: string;
  expires_at: Date;
  device_fingerprint: string | null;
  registration_ip: string | null;
}

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Normalize a phone number for storage + duplicate comparison. */
export const normalizePhone = (phone: string): string => phone.replace(/[\s\-()]/g, "");

async function deleteExpiredSessions(): Promise<void> {
  await pool.query(`DELETE FROM registration_sessions WHERE expires_at < now()`);
}

/**
 * Step 1: create a new registration session for `email`.
 * Rejects (409) if the email already has an account or an active session.
 * Returns the new session id (+ initial expiry + step). Callers must then issue
 * + deliver the email OTP.
 */
export async function createRegistrationSession(
  email: string,
  deviceFingerprint: string,
  registrationIp: string
): Promise<{ id: string; email: string; current_step: number; expires_at: Date }> {
  // Opportunistic cleanup of abandoned/expired sessions.
  await deleteExpiredSessions();

  const normalized = normalizeEmail(email);

  const taken = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE email = $1`,
    [normalized]
  );
  if (taken.rows.length > 0) {
    throw createHttpError(
      409,
      "An account with this email already exists. Please sign in instead.",
      { code: "email_taken" }
    );
  }

  const active = await pool.query<{ id: string }>(
    `SELECT id FROM registration_sessions
      WHERE email = $1 AND status = 'active'`,
    [normalized]
  );
  if (active.rows.length > 0) {
    throw createHttpError(
      409,
      "A registration is already in progress for this email — resume it using its registration_session_id.",
      { code: "registration_in_progress" }
    );
  }

  const id = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(
    Date.now() + config.registration_session_ttl_minutes * 60 * 1000
  );

  await pool.query(
    `INSERT INTO registration_sessions
       (id, email, current_step, expires_at, device_fingerprint, registration_ip)
     VALUES ($1, $2, 2, $3, $4, $5)`,
    [id, normalized, expiresAt, deviceFingerprint, registrationIp]
  );

  return { id, email: normalized, current_step: 2, expires_at: expiresAt };
}

/**
 * Load the active session for a request, rejecting expired or unknown/missing
 * ones with the machine-readable error codes expected by the frontend.
 */
export async function getActiveSession(
  sessionId: string
): Promise<RegistrationSessionRow> {
  const result = await pool.query<RegistrationSessionRow>(
    `SELECT id, email, email_verified, username, first_name, last_name,
            date_of_birth, password_hash, phone_number, phone_verified,
            accepted_terms, terms_accepted_at, current_step, status, expires_at,
            device_fingerprint, registration_ip
       FROM registration_sessions
      WHERE id = $1 AND status = 'active'`,
    [sessionId]
  );
  const row = result.rows[0];
  if (!row) {
    throw createHttpError(400, "Registration session not found or already completed", {
      code: "registration_session_not_found",
    });
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw createHttpError(
      400,
      "This registration session has expired. Please start over.",
      { code: "registration_session_expired" }
    );
  }
  return row;
}

/**
 * Enforce that a session is at the expected step. `expected` is the step index
 * of the endpoint being called. Out-of-order calls get a uniform 409.
 */
export function requireStep(
  session: RegistrationSessionRow,
  expected: number
): void {
  if (session.current_step < expected) {
    throw createHttpError(
      409,
      `This step cannot be submitted yet — complete the earlier steps first.`,
      { code: "step_out_of_order" }
    );
  }
  if (session.current_step > expected) {
    throw createHttpError(
      409,
      "This step has already been completed.",
      { code: "step_out_of_order" }
    );
  }
}

/** Advance the session to the next step and refresh the sliding expiry window. */
async function advance(sessionId: string, nextStep: number): Promise<void> {
  const expiresAt = new Date(
    Date.now() + config.registration_session_ttl_minutes * 60 * 1000
  );
  await pool.query(
    `UPDATE registration_sessions
        SET current_step = $1, expires_at = $2, updated_at = now()
      WHERE id = $3`,
    [nextStep, expiresAt, sessionId]
  );
}

export async function markEmailVerified(sessionId: string): Promise<void> {
  await advance(sessionId, 3);
  await pool.query(
    `UPDATE registration_sessions SET email_verified = TRUE WHERE id = $1`,
    [sessionId]
  );
}

export async function saveProfile(
  sessionId: string,
  profile: {
    first_name: string;
    last_name: string;
    username: string;
    date_of_birth: string;
  }
): Promise<void> {
  // Username must be globally unique across users, and not claimed by another
  // in-progress registration that will finalize later. Both checks are
  // CASE-INSENSITIVE so `JohnDoe` cannot be registered alongside `johndoe`;
  // they are backed by the functional indexes from migration 038
  // (users_username_lower_key is UNIQUE, so the database enforces this even if
  // two finalize calls race past these pre-checks).
  const taken = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE LOWER(username) = LOWER($1)`,
    [profile.username]
  );
  const pending = await pool.query<{ id: string }>(
    `SELECT id FROM registration_sessions
      WHERE LOWER(username) = LOWER($1) AND id <> $2 AND status = 'active'`,
    [profile.username, sessionId]
  );
  if (taken.rows.length > 0 || pending.rows.length > 0) {
    throw createHttpError(409, "That username is already taken", {
      code: "username_taken",
    });
  }
  await advance(sessionId, 4);
  await pool.query(
    `UPDATE registration_sessions
        SET first_name = $1, last_name = $2, username = $3, date_of_birth = $4
      WHERE id = $5`,
    [
      profile.first_name,
      profile.last_name,
      profile.username,
      profile.date_of_birth,
      sessionId,
    ]
  );
}

export async function savePasswordHash(
  sessionId: string,
  passwordHash: string
): Promise<void> {
  await advance(sessionId, 5);
  await pool.query(
    `UPDATE registration_sessions SET password_hash = $1 WHERE id = $2`,
    [passwordHash, sessionId]
  );
}

export async function savePhone(sessionId: string, phone: string): Promise<void> {
  // The duplicate-phone check runs against verified accounts (a phone that is
  // already in use by a live account cannot be reused in a new registration).
  const taken = await pool.query<{ id: number }>(
    `SELECT id FROM users
      WHERE phone_number = $1 AND phone_number IS NOT NULL AND is_verified = TRUE`,
    [phone]
  );
  if (taken.rows.length > 0) {
    throw createHttpError(409, "That phone number is already in use", {
      code: "phone_taken",
    });
  }
  await pool.query(
    `UPDATE registration_sessions SET phone_number = $1 WHERE id = $2`,
    [phone, sessionId]
  );
}

export async function markPhoneVerified(sessionId: string): Promise<void> {
  await advance(sessionId, 6);
  await pool.query(
    `UPDATE registration_sessions SET phone_verified = TRUE WHERE id = $1`,
    [sessionId]
  );
}

export async function setConsentAccepted(sessionId: string): Promise<void> {
  await advance(sessionId, 7);
  await pool.query(
    `UPDATE registration_sessions SET accepted_terms = TRUE, terms_accepted_at = now() WHERE id = $1`,
    [sessionId]
  );
}

/**
 * Step 7 finalize: create the permanent `users` row + better-auth pairing, then
 * delete the (now-completed) session. Wrapped in a single transaction with a
 * once-only `status` flip so a double finalize cannot create a second user.
 */
export async function finalizeRegistration(
  sessionId: string
): Promise<{
  id: number;
  username: string;
  email: string;
  created_at: Date;
  pending_review: boolean;
}> {
  const session = await getActiveSession(sessionId);
  requireStep(session, 7);

  if (
    !session.email_verified ||
    !session.username ||
    !session.first_name ||
    !session.last_name ||
    !session.password_hash ||
    !session.date_of_birth ||
    !session.accepted_terms ||
    !session.phone_number ||
    !session.phone_verified
  ) {
    throw createHttpError(
      400,
      "Registration is incomplete — not all steps have been completed.",
      { code: "registration_incomplete" }
    );
  }

  const name = `${session.first_name} ${session.last_name}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Once-only guard: only a still-`active` session may be finalized.
    const flipped = await client.query(
      `UPDATE registration_sessions
          SET status = 'finalizing'
        WHERE id = $1 AND status = 'active'
        RETURNING id`,
      [sessionId]
    );
    if (flipped.rowCount !== 1) {
      await client.query("ROLLBACK");
      throw createHttpError(
        400,
        "Registration session not found or already completed",
        { code: "registration_session_not_found" }
      );
    }

    const userRes = await client.query<{
      id: number;
      username: string;
      email: string;
      created_at: Date;
    }>(
      `INSERT INTO users
         (first_name, last_name, username, email, password_hash, date_of_birth,
          phone_number, is_verified, is_phone_verified, accepted_terms, terms_accepted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, TRUE, $8, TRUE, $9)
       RETURNING id, username, email, created_at`,
      [
        session.first_name,
        session.last_name,
        session.username,
        session.email,
        session.password_hash,
        new Date(session.date_of_birth),
        session.phone_number,
        session.phone_verified,
        session.terms_accepted_at ?? new Date(),
      ]
    );
    const newUser = userRes.rows[0];
    if (!newUser) {
      await client.query("ROLLBACK");
      throw new Error("Failed to create user row");
    }

    // Always record the fingerprint on the users row (informational for admin).
    await client.query(
      `UPDATE users SET registration_fingerprint = $1 WHERE id = $2`,
      [session.device_fingerprint, newUser.id]
    );

    // Per-device registration cap (Phase D). Skip NO_SIGNAL_FINGERPRINT — every
    // headerless client shares that sentinel and must not collide in one bucket.
    const fp = session.device_fingerprint;
    let pendingReview = false;
    if (fp && fp !== NO_SIGNAL_FINGERPRINT) {
      const countResult = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM device_registrations WHERE device_fingerprint = $1`,
        [fp]
      );
      const count = parseInt(countResult.rows[0]?.count ?? "0", 10);
      if (count >= config.device_registration_cap) {
        pendingReview = true;
        await client.query(
          `UPDATE users SET pending_review = TRUE WHERE id = $1`,
          [newUser.id]
        );
        // Do NOT insert into device_registrations while under review.
      } else {
        await client.query(
          `INSERT INTO device_registrations (device_fingerprint, user_id, ip)
           VALUES ($1, $2, $3)`,
          [fp, newUser.id, session.registration_ip]
        );
      }
    }

    // Pair better-auth rows inside the same transaction (reuses the canonical pairing).
    await pairBetterAuthUser(client, {
      userId: newUser.id,
      email: session.email,
      passwordHash: session.password_hash,
      name,
    });

    // Session is complete — delete it (registration_otps cascade).
    await client.query(`DELETE FROM registration_sessions WHERE id = $1`, [
      sessionId,
    ]);

    await client.query("COMMIT");
    return { ...newUser, pending_review: pendingReview };
  } catch (error) {
    await client.query("ROLLBACK");
    // Map unique-violations on users.email / users.username to friendly 409s.
    if (isUniqueViolation(error)) {
      throw mapUniqueViolation(error);
    }
    throw error;
  } finally {
    client.release();
  }
}

interface PgError extends Error {
  code?: string;
  constraint?: string;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as PgError).code === "23505";
}

function mapUniqueViolation(error: unknown): never {
  const constraint = (error as PgError).constraint ?? "";
  if (constraint.includes("email")) {
    throw createHttpError(409, "An account with this email already exists", {
      code: "email_taken",
    });
  }
  if (constraint.includes("phone")) {
    throw createHttpError(409, "That phone number is already in use", {
      code: "phone_taken",
    });
  }
  throw createHttpError(409, "That username is already taken", {
    code: "username_taken",
  });
}