import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { clientIpKey } from "../../../shared/device/rateLimitKey";
import { config } from "../../../shared/config/config";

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

// Model download limiter — per-USER daily budget (bandwidth protection).
// Keys on req.userId (set by jwtTokenVerifier) so one account cannot rotate
// IPs to bypass the cap. Window is rolling 24h.
export const modelDownloadLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: config.model_download_max_per_day,
  keyGenerator: (req: Request): string =>
    typeof req.userId === "number" ? `user:${req.userId}` : clientIpKey(req),
  message: {
    success: false,
    message: `Daily model download limit reached (${config.model_download_max_per_day}/day). Try again tomorrow.`,
  },
  standardHeaders: true,
  legacyHeaders: false,
});
