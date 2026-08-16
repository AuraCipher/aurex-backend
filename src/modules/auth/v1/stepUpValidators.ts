import { body, param, ValidationChain } from "express-validator";

/**
 * Per-endpoint validation chains for the device/location memory endpoints
 * (step-up login, device management, alert trust link). Reuses the repo idiom:
 * express-validator chains + the shared validateRequest middleware.
 */

/** step_up_id is a uuid (v4) minted server-side by login_otps. */
const stepUpIdChain = () =>
  body("stepUpId")
    .trim()
    .notEmpty()
    .withMessage("stepUpId is required")
    .matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    .withMessage("Invalid stepUpId");

/** Verify — stepUpId + 6-digit code + the same credentials as the original login. */
export const stepUpVerifyValidator = (): ValidationChain[] => [
  stepUpIdChain(),
  body("code")
    .trim()
    .notEmpty()
    .withMessage("Verification code is required")
    .matches(/^\d{6}$/)
    .withMessage("Verification code must be 6 digits"),
  body("identifier")
    .trim()
    .notEmpty()
    .withMessage("Identifier is required"),
  body("password")
    .trim()
    .notEmpty()
    .withMessage("Password is required"),
  // Client choice: mark this device trusted (skip step-up next login) or not.
  // Optional — absent/false leaves the device untrusted but the session still
  // succeeds (the device is simply asked for step-up again next time).
  body("trustDevice").optional().isBoolean().withMessage("trustDevice must be a boolean"),
];

/** Resend — just the step_up_id. */
export const stepUpResendValidator = (): ValidationChain[] => [stepUpIdChain()];

/** Device id path param for DELETE /devices/:id. */
export const deviceIdParamValidator = (): ValidationChain[] => [
  param("id")
    .trim()
    .notEmpty()
    .withMessage("Device id is required")
    .isInt({ min: 1 })
    .withMessage("Invalid device id"),
];
