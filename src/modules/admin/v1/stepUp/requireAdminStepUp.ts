import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../../../shared/auth/betterAuth";
import * as AdminStepUpService from "./AdminStepUpService";

/**
 * L9: every admin DATA route runs behind this gate (after jwtTokenVerifier +
 * isAdmin). It resolves the CURRENT better-auth session from the bearer header
 * and requires an unexpired admin_step_ups marker for that session id.
 *
 * Why session-bound: admin login is a normal JWT with no second factor. A
 * stolen JWT would otherwise call every admin route freely; binding the 2FA to
 * the session means a freshly-completed step-up is valid ONLY for that session
 * AND for ADMIN_STEP_UP_TTL_MINUTES, and a stolen JWT (even with its session)
 * without a marker is dead. The marker is cascade-deleted with the session
 * (migration 037), so revoking sessions also revokes the step-up.
 */
const requireAdminStepUp = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    const sessionId = session?.session?.id;
    if (!sessionId) {
      return next(createHttpError(401, "No active session found"));
    }

    const active = await AdminStepUpService.hasActiveAdminStepUp(sessionId);
    if (!active) {
      return next(
        createHttpError(403, "Admin step-up verification required", {
          code: "admin_step_up_required",
        })
      );
    }

    next();
  } catch (error) {
    next(error);
  }
};

export { requireAdminStepUp };