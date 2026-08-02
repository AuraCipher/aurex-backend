import { Router } from "express";
import { jwtTokenVerifier } from "./signIn/jwtTokenVerifierMiddleware";
import { loginLimiter, registerLimiter } from "./authRateLimit";
import { registerValidator } from "./signUp/authValidatorMiddleware";
import { validateRequest } from "./signUp/validateRequestMiddleWare";
import { checkUserUnique } from "./signUp/dbCheckMiddleWare";
import { disposableEmailCheck } from "./signUp/disposableEmailMiddleware";
import { breachedPasswordCheck } from "./signUp/breachedPasswordMiddleware";
import { ageGate } from "./signUp/ageGateMiddleware";
import { loginUser } from "./loginController";
import { createUser } from "./registrationController";
import { verifyEmail, resendOtp } from "./verifyEmailController";
import { getMe } from "./getMeController";
import { changePassword } from "./changePasswordController";
import { updateProfile } from "./updateProfileController";

const authRouter = Router();

// POST /login — authenticate existing user
authRouter.post("/login", loginLimiter, loginUser);

// POST /createUser — register a new account
// Registration security checks run between validation and uniqueness:
// disposable email -> breached password -> age gate.
authRouter.post(
  "/createUser",
  registerLimiter,
  registerValidator(),
  validateRequest,
  disposableEmailCheck,
  breachedPasswordCheck,
  ageGate,
  checkUserUnique,
  createUser
);

// POST /verify-email — confirm an emailed OTP and mark the account verified.
authRouter.post("/verify-email", registerLimiter, verifyEmail);

// POST /verify-email/resend — issue a fresh OTP (honors resend cooldown).
authRouter.post("/verify-email/resend", registerLimiter, resendOtp);

// GET /me — get current authenticated user's profile
authRouter.get("/me", jwtTokenVerifier, getMe);

// PATCH /profile — update current user's profile
authRouter.patch("/profile", jwtTokenVerifier, updateProfile);

// POST /change-password — change current user's password
authRouter.post("/change-password", jwtTokenVerifier, changePassword);

export default authRouter;
