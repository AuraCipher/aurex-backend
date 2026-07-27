import rateLimit from "express-rate-limit";

// AI chat limiter — 60 requests per hour per IP because inference is expensive
export const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: {
    success: false,
    message: "Too many AI requests. Please try again in an hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
