import { body, ValidationChain } from "express-validator";

/**
 * Per-step validation chains for the Phase B 7-step registration flow.
 * Reuses the Phase A field constraints (letters-only names, strong password,
 * email format) but splits them into the exact endpoint each step submits.
 */

const sessionIdChain = () =>
  body("registration_session_id")
    .trim()
    .notEmpty()
    .withMessage("registration_session_id is required")
    .matches(/^[a-f0-9]{40,64}$/)
    .withMessage("Invalid registration_session_id");

const otpCodeChain = () =>
  body("code")
    .trim()
    .notEmpty()
    .withMessage("Verification code is required")
    .matches(/^\d{6}$/)
    .withMessage("Verification code must be 6 digits");

const nameChain = (field: string, label: string) =>
  body(field)
    .trim()
    .notEmpty()
    .withMessage(`${label} is required`)
    .isLength({ min: 3, max: 30 })
    .withMessage(`${label} must be 3-30 letters`)
    .matches(/^[a-zA-Z]+$/)
    .withMessage(`${label} can contain only letters`);

/** Step 1 — Email entry (creates the session + sends the email OTP). */
export const startValidator = (): ValidationChain[] => [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("Invalid email format")
    .normalizeEmail(),
];

/** Step 2 — Email OTP confirmation. */
export const verifyEmailValidator = (): ValidationChain[] => [
  sessionIdChain(),
  otpCodeChain(),
];

/** Session-only body (resend OTP / endpoints that just need the session id). */
export const sessionOnlyValidator = (): ValidationChain[] => [sessionIdChain()];

/** Step 3 — Name + username + DOB. */
export const profileValidator = (): ValidationChain[] => [
  sessionIdChain(),
  nameChain("first_name", "First name"),
  nameChain("last_name", "Last name"),
  body("username")
    .trim()
    .notEmpty()
    .withMessage("Username is required")
    .isLength({ min: 3, max: 30 })
    .withMessage("Username must be 3-30 characters")
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage("Username can contain letters, numbers, underscore only"),
  body("date_of_birth")
    .trim()
    .notEmpty()
    .withMessage("Date of birth is required")
    .isISO8601()
    .withMessage("Invalid date_of_birth format (use YYYY-MM-DD)"),
];

/** Step 4 — Password + confirm. */
export const passwordValidator = (): ValidationChain[] => [
  sessionIdChain(),
  body("password")
    .trim()
    .notEmpty()
    .withMessage("Password is required")
    .isStrongPassword({
      minLength: 8,
      minLowercase: 1,
      minUppercase: 1,
      minNumbers: 1,
      minSymbols: 1,
    })
    .withMessage("Password must be strong"),
  body("confirmPassword")
    .trim()
    .custom((value, { req }) => value === req.body.password)
    .withMessage("Passwords do not match"),
];

/** Step 5a — Phone entry (sends the phone OTP). */
export const phoneValidator = (): ValidationChain[] => [
  sessionIdChain(),
  body("phone_number")
    .trim()
    .notEmpty()
    .withMessage("Phone number is required")
    .matches(/^\+?[0-9]{7,15}$/)
    .withMessage("Phone number must be 7-15 digits, optionally prefixed with +"),
];

/** Step 5b — Phone OTP confirmation. */
export const verifyPhoneValidator = (): ValidationChain[] => [
  sessionIdChain(),
  otpCodeChain(),
];

/** Step 6 — Consent. The field must be present; the controller then enforces
 *  the truthy check so the machine-readable `terms_not_accepted` code is
 *  emitted (instead of a generic validator 400), matching the Phase A contract.
 */
export const consentValidator = (): ValidationChain[] => [
  sessionIdChain(),
  body("accepted_terms")
    .exists()
    .withMessage("You must accept the terms of service"),
];

/** Step 7 — Finalize (only the session id). */
export const finalizeValidator = (): ValidationChain[] => [sessionIdChain()];