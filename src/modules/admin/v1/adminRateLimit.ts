import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

/**
 * L7: per-IP limiter for EVERY admin route (mounted on the admin router AFTER
 * jwtTokenVerifier + isAdmin, before the handler). 300 requests / 15 min per
 * IP — generous for a single admin dashboard operator browsing stats/tables,
 * but a hard ceiling that caps a stolen-JWT blast (each 403/500 from a
 * fuzzing attacker still eats the bucket, and the step-up gate on top makes
 * even valid-cookie scraping costly).
 *
 * Keys on the SAME proxy-aware IP the rest of the device layer uses (clientIp
 * honors TRUST_PROXY=1 and reads X-Forwarded-For), so behind a reverse proxy
 * the whole fleet does NOT collapse into one shared bucket (the default
 * req.ip would key on the proxy socket).
 */
export const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many admin requests. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Per-IP limiter for POST /admin/step-up/request + /step-up/verify (20 / 15
 * min). Minting/consuming admin step-up OTPs is rare (one code per admin
 * session), so a small budget is plenty for a legit admin while capping a
 * brute-force of the 6-digit code or an email-bombing via resend loops.
 * Separate from adminLimiter deliberately: a 300/15min general bucket would
 * couple the two traffic classes and let an admin data-browsing session
 * quietly exhaust the step-up budget.
 */
export const adminStepUpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many admin step-up attempts. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});