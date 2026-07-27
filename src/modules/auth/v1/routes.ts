import { Router } from "express";
import { jwtTokenVerifier } from "./signIn/jwtTokenVerifierMiddleware";
import { loginLimiter, registerLimiter } from "./authRateLimit";
import { registerValidator } from "./signUp/authValidatorMiddleware";
import { validateRequest } from "./signUp/validateRequestMiddleWare";
import { checkUserUnique } from "./signUp/dbCheckMiddleWare";
import { loginUser } from "./loginController";
import { createUser } from "./registrationController";
import { getMe } from "./getMeController";
import { changePassword } from "./changePasswordController";
import { updateProfile } from "./updateProfileController";

const authRouter = Router();

// POST /login — authenticate existing user
authRouter.post("/login", loginLimiter, loginUser);

// POST /createUser — register a new account
authRouter.post("/createUser", registerLimiter, registerValidator(), validateRequest, checkUserUnique, createUser);

// GET /me — get current authenticated user's profile
authRouter.get("/me", jwtTokenVerifier, getMe);

// PATCH /profile — update current user's profile
authRouter.patch("/profile", jwtTokenVerifier, updateProfile);

// POST /change-password — change current user's password
authRouter.post("/change-password", jwtTokenVerifier, changePassword);

export default authRouter;
