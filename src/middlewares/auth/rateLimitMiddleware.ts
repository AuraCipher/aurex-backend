import rateLimit from "express-rate-limit";

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: {
    success: false,
    message: "Too many accounts created. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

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

// AI chat limiter — 60 requests per hour per IP because inference is expensive
// even on free-tier models (Ollama/Groq). Prevents runaway loops from clients.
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