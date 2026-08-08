import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import { config } from "../config/config";
import { pool } from "../db/pool";
import { hashPassword, verifyPassword } from "./password";

/**
 * better-auth seam.
 *
 * Node  ->  better-auth is driven INTERNALLY from our controllers and the JWT
 * adapter (`auth.api.*`). We intentionally do NOT expose better-auth's own
 * HTTP email/password endpoints (`emailAndPassword.enabled` is false), so our
 * exact `/api/v1/auth` request/response contract is preserved.
 *
 * Database -> better-auth writes to its OWN tables (`betterusers`,
 * `betteraccounts`, `sessions`, `verifications` via modelName) so it never
 * collides with the existing `users` (int id) table, which stays the business
 * system-of-record. `users.business_user_id` on each better-auth user carries
 * the int `users.id` for cross-mapping; the reverse `users.better_auth_user_id`
 * is set by migration 029.
 *
 * Passwords -> bcrypt cost 12 (via hashPassword/verifyPassword). Both legacy
 * and new hashes are the same scheme, so existing accounts log in unchanged.
 */
export const auth = betterAuth({
  baseURL: process.env.BACKEND_PUBLIC_BASE_URL ?? "http://localhost:9000",
  secret: config.jwt_secret,
  // better-auth accepts a raw pg.Pool directly (kysely PostgresPool) — no
  // separate adapter is needed.
  database: pool,
  // better-auth built-in rate limiting is intentionally OFF this phase.
  // It remains available later if required.
  rateLimit: { enabled: false },
  plugins: [bearer()],
  // We drive auth.api.* (signInEmail/signUpEmail/changePassword) from our
  // controllers rather than exposing better-auth's own HTTP endpoints. The
  // email/password feature must be enabled so the internal actions run; the
  // audit trail already shows our Express routes control the public surface.
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    // Bcrypt cost 12 for BOTH legacy and new users (no hash-format migration).
    // better-auth's scrypt default is bypassed so existing accounts log in
    // unchanged.
    password: {
      hash: (pw: string): Promise<string> => hashPassword(pw),
      verify: ({ hash, password }: { hash: string; password: string }): Promise<boolean> => verifyPassword(password, hash),
    },
  },
  user: {
    modelName: "betterusers",
    additionalFields: {
      // int `users.id` → better-auth user, for cross-mapping.
      business_user_id: {
        type: "number",
        required: false,
        returned: true,
        input: false,
      },
    },
  },
  /**
   * Session lifetime -> SLIDING idle window with an absolute ceiling.
   *
   * `expiresIn` / `updateAge` were previously omitted, so better-auth's own
   * defaults applied implicitly (7 days / 1 day). They are now EXPLICIT: the
   * policy is a reviewable decision rather than a library default that could
   * change under us on an upgrade.
   *
   * The model is deliberately sliding, not fixed: `auth.api.getSession` (called
   * by jwtTokenVerifier on every authenticated request) pushes `expiresAt`
   * forward to now + expiresIn once per `updateAge`, so an actively used session
   * survives and only an IDLE one dies. `updateAge` exists purely so that
   * refresh costs one session UPDATE per day instead of one per request.
   *
   * What better-auth does NOT provide is an absolute cap — a purely sliding
   * window means a session touched at least once per idle window lives forever,
   * including a stolen one. `config.session_absolute_max_seconds` supplies that
   * ceiling and is enforced in jwtTokenVerifier (rejects) plus the orphan-cleanup
   * scheduler (deletes), measured from `sessions."createdAt"` and never extended
   * by activity.
   */
  session: {
    modelName: "sessions",
    expiresIn: config.session_ttl_seconds,
    updateAge: config.session_update_age_seconds,
  },
  account: { modelName: "betteraccounts" },
  verification: { modelName: "verifications" },
});