import { Router } from "express";
import * as AdminUserController from "./users/AdminUserController";
import * as AdminChatController from "./chats/AdminChatController";
import * as AdminVaultController from "./vaults/AdminVaultController";
import * as AdminNoteController from "./notes/AdminNoteController";
import * as AdminTelemetryController from "./telemetry/AdminTelemetryController";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { isAdmin } from "../../../middlewares/isAdminMiddleware";

const adminRouter = Router();

// Admin stats
adminRouter.get("/stats", jwtTokenVerifier, isAdmin, AdminTelemetryController.getStats);
adminRouter.get("/telemetry", jwtTokenVerifier, isAdmin, AdminTelemetryController.getTelemetry);

// User Management
adminRouter.get("/users", jwtTokenVerifier, isAdmin, AdminUserController.getUsers);
adminRouter.get("/users/:id", jwtTokenVerifier, isAdmin, AdminUserController.getUserDetail);
// Support/manual unlock for a forced_password_reset account lock. Same admin
// gate as every admin route (jwtTokenVerifier + isAdmin); first admin WRITE
// route — method differs from GET /users/:id so ordering is safe.
adminRouter.post("/users/:id/unlock", jwtTokenVerifier, isAdmin, AdminUserController.unlockUser);

// Analytics
adminRouter.get("/analytics/registrations", jwtTokenVerifier, isAdmin, AdminTelemetryController.getRegistrationAnalytics);
adminRouter.get("/analytics/voice-verification", jwtTokenVerifier, isAdmin, AdminTelemetryController.getVoiceVerificationAnalytics);
adminRouter.get("/analytics/notes", jwtTokenVerifier, isAdmin, AdminNoteController.getNotesAnalytics);
adminRouter.get("/analytics/vault", jwtTokenVerifier, isAdmin, AdminVaultController.getVaultAnalytics);

// Data Endpoints
adminRouter.get("/data/users", jwtTokenVerifier, isAdmin, AdminUserController.getAllUsersData);
adminRouter.get("/data/chats", jwtTokenVerifier, isAdmin, AdminChatController.getAllChatsData);
adminRouter.get("/data/chats/:id/messages", jwtTokenVerifier, isAdmin, AdminChatController.getChatMessages);
adminRouter.get("/data/vaults", jwtTokenVerifier, isAdmin, AdminVaultController.getAllVaultsData);
adminRouter.get("/data/notes", jwtTokenVerifier, isAdmin, AdminNoteController.getAllNotesData);

export default adminRouter;
