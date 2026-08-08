import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { config } from "../../../shared/config/config";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

/**
 * Dedicated limiter for the capability-token minting endpoint
 * (POST /api/v1/internal/token). Capability tokens grant full dualAuth access
 * to vault/notes/chat/etc, so minting deserves a tighter per-IP throttle than
 * the shared API limiter. Kept separate so GET /api/v1/internal/health is
 * never throttled by the same bucket.
 *
 * Keys on the proxy-aware clientIp rather than the express-rate-limit default
 * req.ip, matching every other limiter in the codebase. The IP allowlist that
 * guards this endpoint is enforced separately against req.ip; this key only
 * decides which bucket a request counts against.
 */
export const tokenLimiter = rateLimit({
  windowMs: config.internal_token_rate_limit_window_ms,
  max: config.internal_token_rate_limit_max,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many token requests. Please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});