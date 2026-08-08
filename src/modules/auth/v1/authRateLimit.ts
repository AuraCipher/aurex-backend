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
 *
 * Failure-only counting (skipSuccessfulRequests: true): only responses with
 * statusCode >= 400 increment the bucket. Successful logins (200 / 202 step-up)
 * are NEVER counted, so a genuine user logging in repeatedly (or an attacker
 * whose guesses happen to succeed) cannot self-lock the account — while a real
 * credential-stuffing streak of 401s still eats the 10-per-15min budget.
 * Caveats (both intended):
 *   1. 403 device blocks (impossible_travel / account_locked / email_not_verified)
 *      are >=400 and still count as failures — correct, they are attempts.
 *   2. The status code must be known before the response body is sent (normal
 *      Express flow; the login route is not streaming), otherwise the limiter
 *      cannot classify the request.
 */
export const accountLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  // Only genuine failure streaks (>=400) consume the account budget.
  skipSuccessfulRequests: true,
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

/**
 * Per-IP limiter for POST /recover/request (10/hr). Guards the email-bombing
 * vector: the endpoint ALWAYS returns a neutral 200 (see
 * recoveryController.ts) and mails at most once per locked account, so the
 * per-IP budget caps how many inboxes any one origin can spam per hour.
 */
export const recoverLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req: Request) => clientIp(req),
  message: {
    success: false,
    message: "Too many password-recovery requests. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-ACCOUNT limiter for POST /recover/request (3/hr), identifier-keyed like
 * accountLoginLimiter. Deliberately does NOT set skipSuccessfulRequests: every
 * branch of the handler returns 200 (neutral, anti-enumeration), so the bucket
 * must count ALL requests to actually throttle an attacker hammering one
 * identifier. Without it, an attacker could rotate source IPs and hit the same
 * account's inbox every hour.
 */
export const recoverAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req: Request) => {
    const raw = (req.body as { identifier?: unknown } | undefined)?.identifier;
    const identifier = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return `recover-account:${identifier || clientIp(req)}`;
  },
  message: {
    success: false,
    message: "Too many recovery requests for this account. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for GET /recover/validate (60/15min). Cheap oracle, but the
 * raw token is 256 bits of entropy — brute force is moot; the budget only
 * defuses enumeration-of-spam at scale.
 */
export const recoverValidateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: (req: Request) => clientIp(req),
  message: {
    success: false,
    message: "Too many recovery-token checks. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for POST /recover/consume (5/hr). Resetting a password is a
 * rare, high-stakes event; a small budget is plenty for a legit owner while
 * capping replay attempts from a stolen link.
 */
export const recoverConsumeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req: Request) => clientIp(req),
  message: {
    success: false,
    message: "Too many password-reset attempts. Please try again after 1 hour.",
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
