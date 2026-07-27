import rateLimit from "express-rate-limit";

// Stricter limiter for vault/password operations — sensitive data deserves
// tighter throttling to slow down brute-force or scraping attempts
export const vaultLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  message: {
    success: false,
    message: "Too many vault requests. Please try again in 5 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
