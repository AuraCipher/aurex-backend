import { Request, Response, NextFunction } from "express";
import { config } from "../../../shared/config/config";
import { issueCapabilityToken } from "./serviceAuthService";

/**
 * POST /api/v1/internal/token
 * Exchange a pre-verified scope request for a capability token.
 * This endpoint is called by the Python AI service when it needs a
 * capability token to call a backend endpoint on behalf of a user.
 *
 * Protected by INTERNAL_API_KEY shared secret.
 */
export async function issueToken(req: Request, res: Response, next: NextFunction) {
  try {
    const { uid, scope, rid, tid } = req.body;

    if (!uid || !scope || !tid) {
      return res.status(400).json({ error: "uid, scope, and tid are required" });
    }

    const { token, jti } = issueCapabilityToken(uid, scope, tid, rid);

    res.json({ token, jti, exp_in: config.service_auth_token_expiry_sec });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/internal/health
 * Health check for the service auth infrastructure.
 */
export async function health(_req: Request, res: Response) {
  res.json({ status: "ok", service: "service-auth" });
}
