import { Router, type RequestHandler } from "express";
import * as AdminUserController from "./users/AdminUserController";
import * as AdminFlaggedController from "./users/AdminFlaggedController";
import * as AdminChatController from "./chats/AdminChatController";
import * as AdminVaultController from "./vaults/AdminVaultController";
import * as AdminNoteController from "./notes/AdminNoteController";
import * as AdminTelemetryController from "./telemetry/AdminTelemetryController";
import * as AdminStepUpController from "./stepUp/AdminStepUpController";
import * as AdminActivityController from "./activity/AdminActivityController";
import { adminActivityValidator } from "./activity/AdminActivityValidators";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { isAdmin } from "../../../middlewares/isAdminMiddleware";
import { adminLimiter, adminStepUpLimiter } from "./adminRateLimit";
import { requireAdminStepUp } from "./stepUp/requireAdminStepUp";
import { validateRequest } from "../../auth/v1/signUp/validateRequestMiddleWare";

const adminRouter = Router();

/**
 * L7 + L9 middleware sandwiches (kept as per-route inline arrays so the
 * integration test's `route.stack` introspection — handlers[0] jwt,
 * handlers[1] isAdmin — stays stable):
 *  - adminAuth:      jwtTokenVerifier + isAdmin + adminLimiter   (EVERY admin route)
 *  - adminData:      adminAuth + requireAdminStepUp              (every DATA route)
 *  - step-up routes: adminAuth + adminStepUpLimiter              (mint the marker,
 *                    so they must NOT require it)
 *
 * L9 justification: admin login is a normal JWT; requireAdminStepUp binds the
 * 2FA to the CURRENT better-auth session (admin_step_ups.session_id), so a
 * freshly-completed step-up is valid only for that session + TTL, and a stolen
 * JWT without a marker cannot call ANY admin data route (including writes like
 * /users/:id/unlock).
 */
const adminAuth: RequestHandler[] = [jwtTokenVerifier, isAdmin, adminLimiter];
const adminData: RequestHandler[] = [...adminAuth, requireAdminStepUp];

// Admin stats
adminRouter.get("/stats", ...adminData, AdminTelemetryController.getStats);
adminRouter.get("/telemetry", ...adminData, AdminTelemetryController.getTelemetry);

// User Management — literal routes BEFORE /users/:id to avoid param collision
adminRouter.get("/users", ...adminData, AdminUserController.getUsers);
adminRouter.get("/users/flagged", ...adminData, AdminFlaggedController.getFlaggedUsers);
adminRouter.post(
  "/users/:id/approve-registration",
  ...adminData,
  AdminFlaggedController.approveRegistration
);
adminRouter.get("/users/:id", ...adminData, AdminUserController.getUserDetail);
// Support/manual unlock for a forced_password_reset account lock. First admin
// WRITE route — also gated by the step-up (a stolen JWT must not unlock
// accounts); method differs from GET /users/:id so ordering is safe.
adminRouter.post("/users/:id/unlock", ...adminData, AdminUserController.unlockUser);

// Analytics
adminRouter.get("/analytics/registrations", ...adminData, AdminTelemetryController.getRegistrationAnalytics);
adminRouter.get("/analytics/voice-verification", ...adminData, AdminTelemetryController.getVoiceVerificationAnalytics);
adminRouter.get("/analytics/notes", ...adminData, AdminNoteController.getNotesAnalytics);
adminRouter.get("/analytics/vault", ...adminData, AdminVaultController.getVaultAnalytics);

// Data Endpoints
adminRouter.get("/data/users", ...adminData, AdminUserController.getAllUsersData);
adminRouter.get("/data/chats", ...adminData, AdminChatController.getAllChatsData);
adminRouter.get("/data/chats/:id/messages", ...adminData, AdminChatController.getChatMessages);
adminRouter.get("/data/vaults", ...adminData, AdminVaultController.getAllVaultsData);
adminRouter.get("/data/notes", ...adminData, AdminNoteController.getAllNotesData);

// Full activity log — exposes raw ip/device/metadata/risk data, so it sits
// behind the same adminData (jwt + isAdmin + limiter + step-up) guard as
// every /data/* route.
adminRouter.get(
  "/activity",
  ...adminData,
  adminActivityValidator(),
  validateRequest,
  AdminActivityController.getActivity
);

// L9 step-up (admin 2FA). These two MINT the session marker, so they run the
// admin limiter + the tighter step-up limiter but NOT requireAdminStepUp.
adminRouter.post(
  "/step-up/request",
  jwtTokenVerifier,
  isAdmin,
  adminLimiter,
  adminStepUpLimiter,
  AdminStepUpController.requestStepUp
);
adminRouter.post(
  "/step-up/verify",
  jwtTokenVerifier,
  isAdmin,
  adminLimiter,
  adminStepUpLimiter,
  AdminStepUpController.verifyStepUp
);

export default adminRouter;