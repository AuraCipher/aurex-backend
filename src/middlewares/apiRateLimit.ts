import rateLimit from "express-rate-limit";

// General API limiter for authenticated CRUD routes (notes, thinkbox, etc.)
// 100 requests per minute per IP — generous enough for normal use,
// tight enough to slow down scraping or abuse
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: {
    success: false,
    message: "Too many requests. Please slow down.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
