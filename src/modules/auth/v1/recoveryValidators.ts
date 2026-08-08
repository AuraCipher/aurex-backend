import { body, ValidationChain } from "express-validator";

/**
 * Per-endpoint validation chains for the self-service password recovery flow
 * (/recover/request, /recover/validate, /recover/consume). Reuses the repo
 * idiom: express-validator chains + the shared validateRequest middleware.
 */

/** POST /recover/request — an email or username; normalized in the controller. */
export const recoverRequestValidator = (): ValidationChain[] => [
  body("identifier").trim().notEmpty().withMessage("Identifier is required"),
];

/**
 * POST /recover/consume — the raw emailed token + the new password.
 * Password floor matches /change-password exactly (min 8 chars); the token is
 * the bearer credential here, so no current-password is required.
 */
export const recoverConsumeValidator = (): ValidationChain[] => [
  body("token").trim().notEmpty().withMessage("Recovery token is required"),
  body("newPassword")
    .isLength({ min: 8 })
    .withMessage("Password must be at least 8 characters"),
];