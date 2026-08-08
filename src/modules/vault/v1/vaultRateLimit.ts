import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

// Stricter limiter for vault/password operations — sensitive data deserves
// tighter throttling to slow down brute-force or scraping attempts.
//
// Keys on the proxy-aware clientIp rather than the express-rate-limit default
// req.ip, so behind a reverse proxy the whole fleet does not collapse into one
// shared bucket that a single bad actor can exhaust for everyone.
export const vaultLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many vault requests. Please try again in 5 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
