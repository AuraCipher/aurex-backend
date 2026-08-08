import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

// App control limiter — 30 requests per minute per IP.
// Phone automation commands should be deliberate, not spammed.
//
// Keys on the proxy-aware clientIp rather than the express-rate-limit default
// req.ip, so behind a reverse proxy the whole fleet does not collapse into one
// shared bucket that a single bad actor can exhaust for everyone.
export const appControlLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many app control requests. Please slow down.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
