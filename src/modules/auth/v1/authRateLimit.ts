import rateLimit from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";
import { config } from "../../../shared/config/config";
import { clientIpKey } from "../../../shared/device/rateLimitKey";
import { logEvent } from "../../../shared/activity-log/service";

/**
 * Custom 429 handler for the login limiters: fires a login.rate_limited
 * activity event, then replicates the express-rate-limit v8 default send
 * EXACTLY (status + resolved message via res.send), so the response body is
 * byte-identical to the library default (the existing `message` object is
 * preserved as-is).
 */
async function loginLimitHandler(
  req: Request,
  res: Response,
  _next: NextFunction,
  options: { statusCode: number; message: unknown }
): Promise<void> {
  const raw = (req.body as { identifier?: unknown } | undefined)?.identifier;
  const identifier = typeof raw === "string" ? raw : undefined;
  void logEvent({
    userId: null,
    eventType: "login.rate_limited",
    category: "login",
    outcome: "blocked",
    metadata: identifier ? { identifier } : {},
  });
  res.status(options.statusCode);
  const message =
    typeof options.message === "function"
      ? await options.message(req, res)
      : options.message;
  if (!res.writableEnded) res.send(message);
}

/**
 * Same shape for the registration limiter: logs registration.blocked with the
 * submitted email (when present), then replicates the default 429 send.
 */
async function registerLimitHandler(
  req: Request,
  res: Response,
  _next: NextFunction,
  options: { statusCode: number; message: unknown }
): Promise<void> {
  const raw = (req.body as { email?: unknown } | undefined)?.email;
  const email = typeof raw === "string" ? raw : undefined;
  void logEvent({
    userId: null,
    eventType: "registration.blocked",
    category: "registration",
    outcome: "blocked",
    metadata: email ? { email } : {},
  });
  res.status(options.statusCode);
  const message =
    typeof options.message === "function"
      ? await options.message(req, res)
      : options.message;
  if (!res.writableEnded) res.send(message);
}

/**
 * Per-IP limiter for the login/step-up endpoints. Keys on the SAME proxy-aware
 * IP the rest of the device layer uses (clientIp honors TRUST_PROXY=1 and reads
 * X-Forwarded-For), so behind a reverse proxy the whole fleet does NOT collapse
 * into one shared bucket (the default req.ip would key on the proxy socket).
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req: Request) => clientIpKey(req),
  handler: loginLimitHandler,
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
    return `account:${identifier || clientIpKey(req)}`;
  },
  handler: loginLimitHandler,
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
  keyGenerator: (req: Request) => clientIpKey(req),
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
    return `recover-account:${identifier || clientIpKey(req)}`;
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
  keyGenerator: (req: Request) => clientIpKey(req),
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
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many password-reset attempts. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for registration session creation. Keys on the proxy-aware
 * clientIp like every other limiter in this file — the express-rate-limit
 * default req.ip resolves to the socket peer (Express `trust proxy` is left at
 * its default false), which behind a reverse proxy is the PROXY's address for
 * every user. That collapses the whole fleet into ONE bucket of
 * `register_rate_limit_max` (default 3/hour), so a single bad actor could block
 * registration for everybody.
 */
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  // Phase B: this limiter now gates SESSION CREATION (step 1) only, not the
  // whole sequence. Later steps are protected by registration-session existence
  // + the OTP attempt/cooldown limits, so a long happy-path flow is not punished.
  max: config.register_rate_limit_max,
  keyGenerator: (req: Request) => clientIpKey(req),
  handler: registerLimitHandler,
  message: {
    success: false,
    message: "Too many accounts created. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for POST /register/phone (10/hr). Every accepted call triggers
 * a REAL SMS (one send at a time when Twilio goes live), so the per-IP budget
 * caps how many sends any one origin can force per hour regardless of how many
 * registration sessions / phone numbers it sprays. Deliberately does NOT set
 * skipSuccessfulRequests: every 200 the handler issues is one consumed SMS, so
 * ALL requests count (a send must be throttled, not rewarded).
 */
export const phoneStepLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many phone verification attempts. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-NUMBER limiter for POST /register/phone (3/hr), additive to
 * phoneStepLimiter. Stops an attacker rotating source IPs from SMS-bombing one
 * specific victim phone number. The key normalizes the raw body EXACTLY like
 * registrationSessionService.normalizePhone (the value that is saved to the
 * session AND receives the SMS), so `+1 555-123-4567`, `+15551234567` and
 * `+1(555)1234567` all share one bucket. A body without a usable phone_number
 * falls back to the per-IP bucket (junk bodies are rejected by the validator
 * anyway, and this limiter runs BEFORE the validator, so a fallback key can
 * never unlock an SMS send).
 */
export const phoneNumberLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req: Request) => {
    const raw = (req.body as { phone_number?: unknown } | undefined)?.phone_number;
    const phone = typeof raw === "string" ? raw.trim().replace(/[\s\-()]/g, "") : "";
    return `ph:${phone || clientIpKey(req)}`;
  },
  message: {
    success: false,
    message: "Too many SMS verification requests for this number. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for POST /login/alert/confirm (5/hr). The revoke-all security
 * action is rare but high-stakes (kills every session + forces a password
 * reset), so a small budget is plenty for a legit owner while capping replay
 * attempts from a stolen link. Keep it SEPARATE from loginLimiter: a 5/15min
 * login bucket would couple the two traffic classes and the 15-min window does
 * not fit a 30-min-TTL email link.
 */
export const alertConfirmLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many security-alert confirmations. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// TODO: recoverLimiter / recoverAccountLimiter / recoverValidateLimiter /
// recoverConsumeLimiter / phoneStepLimiter / phoneNumberLimiter /
// alertConfirmLimiter are NOT instrumented with logEvent — no fitting
// vocabulary type exists in the 45-type activity set for their 429s.
