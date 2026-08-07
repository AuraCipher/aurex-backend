import rateLimit from "express-rate-limit";
import { config } from "../../../shared/config/config";

/**
 * Dedicated limiter for the capability-token minting endpoint
 * (POST /api/v1/internal/token). Capability tokens grant full dualAuth access
 * to vault/notes/chat/etc, so minting deserves a tighter per-IP throttle than
 * the shared API limiter. Kept separate so GET /api/v1/internal/health is
 * never throttled by the same bucket.
 */
export const tokenLimiter = rateLimit({
  windowMs: config.internal_token_rate_limit_window_ms,
  max: config.internal_token_rate_limit_max,
  message: {
    success: false,
    message: "Too many token requests. Please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});