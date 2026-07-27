import rateLimit from "express-rate-limit";

// App control limiter — 30 requests per minute per IP.
// Phone automation commands should be deliberate, not spammed.
export const appControlLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: {
    success: false,
    message: "Too many app control requests. Please slow down.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
