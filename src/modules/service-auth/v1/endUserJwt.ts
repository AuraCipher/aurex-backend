import { IncomingHttpHeaders } from "http";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../../shared/auth/betterAuth";
import { pool } from "../../../shared/db/pool";

/**
 * Resolve an end-user better-auth bearer JWT to the int business `users.id`.
 *
 * This is the identity anchor for capability-token minting: the AI service
 * relays the end-user JWT (which it already receives on chat tool-calls) in a
 * dedicated `X-End-User-Token` header, and Node verifies it here via
 * better-auth's session resolution. The `uid` minted into the capability token
 * is ALWAYS derived from this verified JWT — the request body may not assert
 * an identity (see serviceAuthController.issueToken).
 *
 * Logic mirrors jwtTokenVerifierMiddleware exactly (auth.api.getSession, then
 * prefer `user.business_user_id`, else reverse-lookup users.better_auth_user_id)
 * but returns the int id instead of mutating req and calling next(), so it can
 * be reused as a pure async resolver inside the token controller.
 */
export async function resolveEndUserJwt(
  userJwt: string,
  headers: IncomingHttpHeaders
): Promise<number> {
  // Reuse the exact better-auth session resolution proven in the JWT verifier —
  // feed the raw token as a Bearer authorization header.
  const session = await auth.api.getSession({
    headers: fromNodeHeaders({ ...headers, authorization: `Bearer ${userJwt}` }),
  });

  const betterUserId = session?.user?.id;
  if (!betterUserId) {
    throw new Error("invalid or expired end-user token");
  }

  // Prefer user.business_user_id (int users.id); else reverse lookup.
  const businessUserId = (session.user as unknown as { business_user_id?: number }).business_user_id;
  let intId: number | undefined = typeof businessUserId === "number" ? businessUserId : undefined;

  if (intId === undefined) {
    const result = await pool.query<{ id: number }>(
      "SELECT id FROM users WHERE better_auth_user_id = $1 LIMIT 1",
      [betterUserId]
    );
    intId = result.rows[0]?.id;
  }

  if (typeof intId !== "number") {
    throw new Error("end-user token has no business user id");
  }

  return intId;
}