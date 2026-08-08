import { config } from "../config/config";

/**
 * Absolute session ceiling.
 *
 * better-auth's session window is SLIDING (see betterAuth.ts): `auth.api.getSession`
 * pushes `expiresAt` forward on activity, and the library offers no native maximum.
 * A session touched at least once per idle window therefore never dies — including
 * a stolen one. This is the ceiling that activity can never extend, measured from
 * `sessions."createdAt"`.
 *
 * It lives in its own module because EVERY path that resolves a better-auth session
 * to a business user must apply it, or the ceiling is not absolute:
 *  - jwtTokenVerifier (all user routes, and the Bearer branch of dualAuth)
 *  - resolveEndUserJwt (capability-token minting for the AI service)
 */
export function isSessionPastAbsoluteMaxAge(createdAt: unknown): boolean {
  const created =
    createdAt instanceof Date
      ? createdAt.getTime()
      : typeof createdAt === "string" || typeof createdAt === "number"
        ? new Date(createdAt).getTime()
        : NaN;

  // Fail OPEN on an unreadable/absent createdAt: the sliding expiry still bounds
  // the session, so a schema/driver surprise must not lock every user out. Log
  // once per call so a silently inert ceiling is visible in the logs — the exact
  // failure class productionGate was written to catch at boot.
  if (Number.isNaN(created)) {
    console.warn(
      "[session] absolute ceiling skipped: session.createdAt is missing or unreadable"
    );
    return false;
  }

  return Date.now() - created > config.session_absolute_max_seconds * 1000;
}
