import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { config } from "../../../shared/config/config";
import { verifyCapabilityToken, safeCompare } from "./serviceAuthService";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { writeAuditEntry } from "./auditService";

/**
 * Middleware factory: returns middleware that verifies the capability token
 * and checks that its scope matches the expected value.
 * Used on internal endpoints that the Python AI service calls.
 */
export function requireServiceToken(expectedScope: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = req.headers["x-service-token"] as string;
      if (!token) {
        writeAuditEntry({
          trace_id: req.traceId ?? "unknown",
          direction: "python_to_node",
          operation: "require_service_token",
          scope: expectedScope,
          user_id: req.userId ?? null,
          verification_result: "rejected",
          error: "missing service token",
        });
        return next(createHttpError(401, "Missing service token"));
      }

      const result = await verifyCapabilityToken(token, expectedScope);
      if (!result.valid || !result.payload) {
        writeAuditEntry({
          trace_id: req.traceId ?? "unknown",
          direction: "python_to_node",
          operation: "require_service_token",
          scope: expectedScope,
          user_id: req.userId ?? null,
          verification_result: "rejected",
          error: result.reason ?? "unknown",
        });
        return next(createHttpError(403, `Service token rejected: ${result.reason}`));
      }

      // Set user context from the capability token
      req.userId = result.payload.uid;
      req.traceId = result.payload.tid;
      req.tokenRid = result.payload.rid;

      writeAuditEntry({
        trace_id: req.traceId,
        direction: "python_to_node",
        operation: "require_service_token",
        scope: expectedScope,
        user_id: req.userId,
        verification_result: "success",
      });

      next();
    } catch (err) {
      next(createHttpError(500, "Service token verification failed"));
    }
  };
}

/**
 * Dual-auth middleware: accepts either a service token (X-Service-Token)
 * or a regular user JWT (Authorization: Bearer).
 * Service tokens take priority if both are present.
 */
export function dualAuth(serviceScope: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const serviceToken = req.headers["x-service-token"] as string;
    const authHeader = req.headers.authorization as string;

    if (serviceToken) {
      // Service-to-service call — verify capability token
      const result = await verifyCapabilityToken(serviceToken, serviceScope);
      if (!result.valid || !result.payload) {
        writeAuditEntry({
          trace_id: req.traceId ?? "unknown",
          direction: "python_to_node",
          operation: "dual_auth",
          scope: serviceScope,
          user_id: req.userId ?? null,
          verification_result: "rejected",
          error: result.reason ?? "unknown",
        });
        return next(createHttpError(403, `Service token rejected: ${result.reason}`));
      }
      req.userId = result.payload.uid;
      req.traceId = result.payload.tid;
      req.tokenRid = result.payload.rid;

      writeAuditEntry({
        trace_id: req.traceId,
        direction: "python_to_node",
        operation: "dual_auth",
        scope: serviceScope,
        user_id: req.userId,
        verification_result: "success",
      });

      return next();
    }

    if (authHeader?.startsWith("Bearer ")) {
      // Regular user call — use existing JWT verifier
      return jwtTokenVerifier(req, _res, next);
    }

    writeAuditEntry({
      trace_id: req.traceId ?? "unknown",
      direction: "python_to_node",
      operation: "dual_auth",
      scope: serviceScope,
      user_id: null,
      verification_result: "rejected",
      error: "no authentication provided",
    });

    return next(createHttpError(401, "Authentication required"));
  };
}

/**
 * Middleware that checks for the internal API key in the X-Internal-Api-Key header.
 * Used to protect internal endpoints like the token issuance endpoint.
 */
export function internalApiKeyGuard(req: Request, _res: Response, next: NextFunction) {
  const apiKey = req.headers["x-internal-api-key"] as string;
  if (!apiKey || !safeCompare(apiKey, config.internal_api_key)) {
    writeAuditEntry({
      trace_id: req.traceId ?? "unknown",
      direction: "python_to_node",
      operation: "internal_api_key_guard",
      scope: "",
      user_id: null,
      verification_result: "rejected",
      error: "invalid internal API key",
    });
    return next(createHttpError(401, "Invalid internal API key"));
  }

  writeAuditEntry({
    trace_id: req.traceId ?? "unknown",
    direction: "python_to_node",
    operation: "internal_api_key_guard",
    scope: "",
    user_id: null,
    verification_result: "success",
  });

  next();
}
