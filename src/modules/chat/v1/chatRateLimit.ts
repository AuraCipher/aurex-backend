import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

// AI chat limiter — 60 requests per hour per IP because inference is expensive.
//
// Keys on the proxy-aware clientIp rather than the express-rate-limit default
// req.ip, so behind a reverse proxy the whole fleet does not collapse into one
// shared bucket that a single bad actor can exhaust for everyone.
export const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many AI requests. Please try again in an hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
