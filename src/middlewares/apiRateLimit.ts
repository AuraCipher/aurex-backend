import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../shared/device/rateLimitKey";

// General API limiter for authenticated CRUD routes (notes, thinkbox, etc.)
// 100 requests per minute per IP — generous enough for normal use,
// tight enough to slow down scraping or abuse
//
// Keys on the SAME proxy-aware IP the rest of the device layer uses (clientIp
// honors TRUST_PROXY=1 and reads X-Forwarded-For). The express-rate-limit
// default keys on req.ip, which — with Express `trust proxy` left at its
// default false — resolves to the socket peer: behind a reverse proxy that is
// the PROXY's address for every user, collapsing the whole fleet into one
// shared bucket that any single bad actor can exhaust for everyone.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many requests. Please slow down.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
