import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";

// Model catalog limiter — 60 requests per 5 minutes per IP.
// Catalog reads are cheap but still auth'd; this is abuse protection, not
// bandwidth protection (that lives on the download endpoint, prompt 02).
export const modelsLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 60,
  keyGenerator: (req: Request) => clientIpKey(req),
  message: {
    success: false,
    message: "Too many catalog requests. Please try again in a few minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
