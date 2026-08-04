import rateLimit from "express-rate-limit";
import { config } from "../../../shared/config/config";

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
  // Phase B: this limiter now gates SESSION CREATION (step 1) only, not the
  // whole sequence. Later steps are protected by registration-session existence
  // + the OTP attempt/cooldown limits, so a long happy-path flow is not punished.
  max: config.register_rate_limit_max,
  message: {
    success: false,
    message: "Too many accounts created. Please try again after 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
