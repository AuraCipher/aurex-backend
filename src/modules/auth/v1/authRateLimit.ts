import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { config } from "../../../shared/config/config";
import { clientIp } from "../../../shared/device/requestIp";

/**
 * Per-IP limiter for the login/step-up endpoints. Keys on the SAME proxy-aware
 * IP the rest of the device layer uses (clientIp honors TRUST_PROXY=1 and reads
 * X-Forwarded-For), so behind a reverse proxy the whole fleet does NOT collapse
 * into one shared bucket (the default req.ip would key on the proxy socket).
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req: Request) => clientIp(req),
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-ACCOUNT limiter (identifier-keyed, additive to loginLimiter). Defends the
 * credential-stuffing case the per-IP limiter can't: an attacker rotating
 * source IPs against a single known account. Keyed on the normalized identifier
 * (falls back to IP when the body is absent) so a burst of failures on one
 * account is throttled regardless of origin IP.
 */
export const accountLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req: Request) => {
    const raw = (req.body as { identifier?: unknown } | undefined)?.identifier;
    const identifier = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return `account:${identifier || clientIp(req)}`;
  },
  message: {
    success: false,
    message: "Too many attempts for this account. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  // Phase B: this limiter now gates SESSION CREATION (step 1) only, not the
  // whole sequence. Later steps are protected by registration-session existence
  // + the OTP attempt/cooldown limits, so a long happy-path flow is not punished.
  max: config.register_rate_limit_max,
  message: {
    success: false,
    message: "Too many accounts created. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
