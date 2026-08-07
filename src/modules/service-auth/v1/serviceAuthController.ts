import { Request, Response, NextFunction } from "express";
import { config } from "../../../shared/config/config";
import { issueCapabilityToken } from "./serviceAuthService";
import { writeAuditEntry } from "./auditService";
import { resolveEndUserJwt } from "./endUserJwt";
import { isAllowedScope } from "./serviceAuthScope";

/**
 * POST /api/v1/internal/token
 * Exchange a verified end-user JWT for a capability token.
 * Called by the Python AI service when it needs a capability token to call a
 * backend endpoint on behalf of a user.
 *
 * Guards (all applied here, on top of internalApiKeyGuard):
 *   1. Source IP must be in config.internal_ip_allowlist (default loopback).
 *   2. `X-End-User-Token` must carry a valid end-user better-auth JWT; the
 *      verified `users.id` derived from it becomes the token's `uid`.
 *   3. The requested scope must match the scope allowlist.
 *   4. The route is rate-limited (tokenLimiter) per IP.
 *
 * The `uid` in the request body is IGNORED entirely — an attacker forging a
 * body uid gets a token bound to the real JWT owner (the lower privilege).
 *
 * Error contract: 400 malformed body (scope/tid), 401 missing/invalid/expired
 * end-user JWT (and unchanged: bad INTERNAL_API_KEY from the guard), 403 source
 * IP not allowed or scope not allowed, 429 rate limit exceeded.
 */
export async function issueToken(req: Request, res: Response, next: NextFunction) {
  try {
    const { scope, rid, tid } = req.body;

    if (!scope || !tid) {
      return res.status(400).json({ error: "scope and tid are required" });
    }

    // 1. Source IP allowlist — the AI service is co-located on loopback.
    const ip = req.ip ?? req.socket.remoteAddress ?? "";
    if (!config.internal_ip_allowlist.has(ip)) {
      writeAuditEntry({
        trace_id: tid,
        direction: "python_to_node",
        operation: "issue_token",
        scope,
        user_id: null,
        verification_result: "rejected",
        error: "forbidden source ip",
      });
      return res.status(403).json({ error: "Forbidden source address" });
    }

    // 2. Identity — derive uid from the verified end-user JWT, never the body.
    const userJwt = req.headers["x-end-user-token"] as string | undefined;
    if (!userJwt) {
      writeAuditEntry({
        trace_id: tid,
        direction: "python_to_node",
        operation: "issue_token",
        scope,
        user_id: null,
        verification_result: "rejected",
        error: "missing end-user token",
      });
      return res.status(401).json({ error: "Missing end-user token" });
    }

    let verifiedUid: number;
    try {
      verifiedUid = await resolveEndUserJwt(userJwt, req.headers);
    } catch (err) {
      writeAuditEntry({
        trace_id: tid,
        direction: "python_to_node",
        operation: "issue_token",
        scope,
        user_id: null,
        verification_result: "rejected",
        error: (err as Error).message || "invalid end-user token",
      });
      return res.status(401).json({ error: "Invalid or expired end-user token" });
    }

    // 3. Scope allowlist.
    if (!isAllowedScope(scope, config.internal_token_scope_allowlist)) {
      writeAuditEntry({
        trace_id: tid,
        direction: "python_to_node",
        operation: "issue_token",
        scope,
        user_id: verifiedUid,
        verification_result: "rejected",
        error: "scope not allowed",
      });
      return res.status(403).json({ error: "Scope not allowed" });
    }

    // 4. Mint a capability token bound to the verified uid.
    const { token, jti } = issueCapabilityToken(verifiedUid, scope, tid, rid);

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