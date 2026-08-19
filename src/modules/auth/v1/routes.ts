import { Router } from "express";
import { jwtTokenVerifier } from "./signIn/jwtTokenVerifierMiddleware";
import {
  loginLimiter,
  accountLoginLimiter,
  registerLimiter,
  phoneStepLimiter,
  phoneNumberLimiter,
  alertConfirmLimiter,
  recoverLimiter,
  recoverAccountLimiter,
  recoverValidateLimiter,
  recoverConsumeLimiter,
} from "./authRateLimit";
import { validateRequest } from "./signUp/validateRequestMiddleWare";
import { emailReputationCheck } from "./signUp/emailReputationMiddleware";
import { breachedPasswordCheck } from "./signUp/breachedPasswordMiddleware";
import { ageGate } from "./signUp/ageGateMiddleware";
import { loginUser } from "./loginController";
import { getMe } from "./getMeController";
import { changePassword } from "./changePasswordController";
import { updateProfile } from "./updateProfileController";
import {
  startRegistration,
  verifyEmailStep,
  resendEmailOtpStep,
  profileStep,
  passwordStep,
  phoneStep,
  verifyPhoneStep,
  resendPhoneOtpStep,
  consentStep,
  finalizeStep,
  getRegistrationStatus,
} from "./registrationSessionController";
import {
  startValidator,
  verifyEmailValidator,
  sessionOnlyValidator,
  profileValidator,
  passwordValidator,
  phoneValidator,
  verifyPhoneValidator,
  consentValidator,
  finalizeValidator,
} from "./registrationStepValidators";
import { verifyStepUp, resendStepUp } from "./stepUpController";
import {
  listDevicesController,
  deleteDeviceController,
  validateAlert,
  confirmAlert,
} from "./deviceListController";
import {
  stepUpVerifyValidator,
  stepUpResendValidator,
  deviceIdParamValidator,
} from "./stepUpValidators";
import {
  requestRecovery,
  validateRecovery,
  consumeRecovery,
} from "./recoveryController";
import {
  recoverRequestValidator,
  recoverConsumeValidator,
} from "./recoveryValidators";
import { getSecurityActivityController } from "./securityActivityController";
import { securityActivityValidator } from "./securityActivityValidators";

const authRouter = Router();

// POST /login — authenticate existing user (extended with the device/location
// memory decision tree: new/unknown devices get a step-up OTP, trusted devices
// pass silently, impossible travel is blocked).
authRouter.post("/login", loginLimiter, accountLoginLimiter, loginUser);

// POST /login/step-up/verify — complete a new-device login with the emailed code
// (also under loginLimiter as defense-in-depth).
authRouter.post(
  "/login/step-up/verify",
  loginLimiter,
  stepUpVerifyValidator(),
  validateRequest,
  verifyStepUp
);

// POST /login/step-up/resend — reissue the step-up code for an active step.
authRouter.post(
  "/login/step-up/resend",
  loginLimiter,
  stepUpResendValidator(),
  validateRequest,
  resendStepUp
);

// GET /login/alert?token=...&device=... — OPEN: "this wasn't me" link emailed
// on a new-device / new-location sign-in. The token itself is the bearer
// credential (no session exists, so no JWT guard). SIDE-EFFECT-FREE: validates
// the token (found, unconsumed, unexpired, device-bound) and returns
// requires_confirmation — the destructive revoke-all is NOT performed here.
// The raw token is never in a state-changing URL; the confirm action is a
// separate POST that moves the token into the request body.
authRouter.get("/login/alert", validateAlert);
// POST /login/alert/confirm — { token, device }: the same validation, then the
// revoke-all (all sessions + device + forced password reset + consume) under
// alertConfirmLimiter. Token is a request-body value, never a URL.
authRouter.post("/login/alert/confirm", alertConfirmLimiter, confirmAlert);

// GET /devices — list the current user's trusted devices (privacy-safe fields).
authRouter.get("/devices", jwtTokenVerifier, listDevicesController);

// DELETE /devices/:id — revoke a trusted device.
authRouter.delete(
  "/devices/:id",
  jwtTokenVerifier,
  deviceIdParamValidator(),
  validateRequest,
  deleteDeviceController
);

// ── 7-step registration (Phase B) ────────────────────────────────────────────
// Step 1 — Email entry. The registerLimiter (60min/3) gates session creation;
//          later steps are protected by session existence + OTP attempt limits.
authRouter.post(
  "/register/start",
  registerLimiter,
  startValidator(),
  validateRequest,
  emailReputationCheck,
  startRegistration
);

// Step 2 — Email OTP verification / resend.
authRouter.post("/register/verify-email", verifyEmailValidator(), validateRequest, verifyEmailStep);
authRouter.post("/register/resend-email-otp", sessionOnlyValidator(), validateRequest, resendEmailOtpStep);

// Step 3 — Name + username + DOB (age-gated).
authRouter.post("/register/profile", profileValidator(), validateRequest, ageGate, profileStep);

// Step 4 — Password (strength in validator; breach-list check here).
authRouter.post("/register/password", passwordValidator(), validateRequest, breachedPasswordCheck, passwordStep);

// Step 5 — Phone entry + phone OTP verify/resend. Each accepted call sends a
// REAL SMS, so the two limiters gate it BEFORE the validator/handler: per-IP
// (10/hr, caps one origin's SMS spend) + per-number (3/hr, stops rotating-IP
// SMS-bombing of one victim number). A 429 always lands before any send.
authRouter.post(
  "/register/phone",
  phoneStepLimiter,
  phoneNumberLimiter,
  phoneValidator(),
  validateRequest,
  phoneStep
);
authRouter.post("/register/verify-phone", verifyPhoneValidator(), validateRequest, verifyPhoneStep);
authRouter.post("/register/resend-phone-otp", sessionOnlyValidator(), validateRequest, resendPhoneOtpStep);

// Step 6 — Consent.
authRouter.post("/register/consent", consentValidator(), validateRequest, consentStep);

// Step 7 — Finalize (creates the permanent account, then deletes the session).
authRouter.post("/register/finalize", finalizeValidator(), validateRequest, finalizeStep);

// Supporting — resumability status for a registration in progress.
authRouter.get("/register/status", getRegistrationStatus);

// GET /me — get current authenticated user's profile
authRouter.get("/me", jwtTokenVerifier, getMe);

// PATCH /profile — update current user's profile
authRouter.patch("/profile", jwtTokenVerifier, updateProfile);

// POST /change-password — change current user's password
authRouter.post("/change-password", jwtTokenVerifier, changePassword);

// ── Self-service password recovery (H4/Chain 3) ─────────────────────────────
// POST /recover/request — neutral 200 to everyone; mails a one-time token ONLY
//                          when the account is email-verified AND security-locked.
//                          Double limiter: per-IP (email-bombing) + per-identifier.
// GET  /recover/validate  — proof-of-possession check of a raw token (no consume).
// POST /recover/consume   — token + newPassword → rotate both stores, clear
//                          forced_password_reset, revoke ALL sessions, burn token.
authRouter.post(
  "/recover/request",
  recoverLimiter,
  recoverAccountLimiter,
  recoverRequestValidator(),
  validateRequest,
  requestRecovery
);
authRouter.get("/recover/validate", recoverValidateLimiter, validateRecovery);
authRouter.post(
  "/recover/consume",
  recoverConsumeLimiter,
  recoverConsumeValidator(),
  validateRequest,
  consumeRecovery
);

// GET /activity/security — the current user's own security activity feed
// (privacy-safe projection: no raw IP/device/metadata/risk fields).
authRouter.get(
  "/activity/security",
  jwtTokenVerifier,
  securityActivityValidator(),
  validateRequest,
  getSecurityActivityController
);

export default authRouter;