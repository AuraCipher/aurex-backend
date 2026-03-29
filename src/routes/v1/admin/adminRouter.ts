import { Router } from "express";
import * as AdminUserController from "../../../controllers/admin/users/AdminUserController";
import * as AdminChatController from "../../../controllers/admin/chats/AdminChatController";
import * as AdminVaultController from "../../../controllers/admin/vaults/AdminVaultController";
import * as AdminNoteController from "../../../controllers/admin/notes/AdminNoteController";
import * as AdminTelemetryController from "../../../controllers/admin/telemetry/AdminTelemetryController";
import { jwtTokenVerifier } from "../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { isAdmin } from "../../../middlewares/auth/isAdminMiddleware";

const adminRouter = Router();

// Admin stats
adminRouter.get("/stats", jwtTokenVerifier, isAdmin, AdminTelemetryController.getStats);
adminRouter.get("/telemetry", jwtTokenVerifier, isAdmin, AdminTelemetryController.getTelemetry);

// User Management
adminRouter.get("/users", jwtTokenVerifier, isAdmin, AdminUserController.getUsers);
adminRouter.get("/users/:id", jwtTokenVerifier, isAdmin, AdminUserController.getUserDetail);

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
