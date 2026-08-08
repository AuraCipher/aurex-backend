import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../../../shared/auth/betterAuth";
import { isSessionPastAbsoluteMaxAge } from "../../../../shared/auth/sessionMaxAge";
import { pool } from "../../../../shared/db/pool";

interface AuthRow {
  id: number;
}

/**
 * Adapter middleware: verifies a better-auth bearer session token and resolves
 * it to the business int `users.id`. Kept at the SAME path/signature so both
 * the auth routes and service-auth (`serviceAuthMiddleware`) can keep using it.
 *
 * req.userId is set to the int `users.id` (the ownership key consumers across
 * vault/notes/chat/voice/admin rely on).
 */
const jwtTokenVerifier = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(createHttpError(401, "Access denied. No token provided."));
  }

  const token = authHeader.split(" ")[1] ?? "";
  if (!token) {
    return next(createHttpError(401, "Access denied. Malformed token."));
  }

  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    const betterUserId = session?.user?.id;
    if (!betterUserId) {
      return next(createHttpError(401, "Invalid or expired token."));
    }

    // Absolute ceiling — the sliding window alone would let an actively used (or
    // stolen) session live forever. The row is reclaimed by the orphan-cleanup
    // sweep, keeping this read path free of writes.
    if (isSessionPastAbsoluteMaxAge((session.session as { createdAt?: unknown } | undefined)?.createdAt)) {
      return next(
        createHttpError(401, "Session expired. Please sign in again.", {
          code: "session_max_age_exceeded",
        })
      );
    }

    // Prefer user.business_user_id (int users.id) when populated, else reverse
    // lookup via users.better_auth_user_id.
    const businessUserId = (session.user as unknown as { business_user_id?: number }).business_user_id;

    let intId: number | undefined = typeof businessUserId === "number" ? businessUserId : undefined;

    if (intId === undefined) {
      const result = await pool.query<AuthRow>(
        "SELECT id FROM users WHERE better_auth_user_id = $1 LIMIT 1",
        [betterUserId]
      );
      const row = result.rows[0];
      intId = row?.id;
    }

    if (typeof intId !== "number") {
      return next(createHttpError(401, "Invalid or expired token."));
    }

    req.userId = intId;
    next();
  } catch (error) {
    return next(createHttpError(401, "Invalid or expired token."));
  }
};

export { jwtTokenVerifier };