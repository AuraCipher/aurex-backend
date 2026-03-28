import { Router } from "express";
import * as AdminDashboardController from "../../../controllers/admin/AdminDashboardController";
import { jwtTokenVerifier } from "../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { isAdmin } from "../../../middlewares/auth/isAdminMiddleware";

const adminRouter = Router();

// Admin stats
adminRouter.get("/stats", jwtTokenVerifier, isAdmin, AdminDashboardController.getStats);
adminRouter.get("/telemetry", jwtTokenVerifier, isAdmin, AdminDashboardController.getTelemetry);

// User Management
adminRouter.get("/users", jwtTokenVerifier, isAdmin, AdminDashboardController.getUsers);
adminRouter.get("/users/:id", jwtTokenVerifier, isAdmin, AdminDashboardController.getUserDetail);

// Analytics
adminRouter.get("/analytics/registrations", jwtTokenVerifier, isAdmin, AdminDashboardController.getRegistrationAnalytics);
adminRouter.get("/analytics/voice-verification", jwtTokenVerifier, isAdmin, AdminDashboardController.getVoiceVerificationAnalytics);
adminRouter.get("/analytics/notes", jwtTokenVerifier, isAdmin, AdminDashboardController.getNotesAnalytics);
adminRouter.get("/analytics/vault", jwtTokenVerifier, isAdmin, AdminDashboardController.getVaultAnalytics);

// Data Endpoints
adminRouter.get("/data/users", jwtTokenVerifier, isAdmin, AdminDashboardController.getAllUsersDataHandler);
adminRouter.get("/data/chats", jwtTokenVerifier, isAdmin, AdminDashboardController.getAllChatsDataHandler);
adminRouter.get("/data/chats/:id/messages", jwtTokenVerifier, isAdmin, AdminDashboardController.getChatMessagesHandler);
adminRouter.get("/data/vaults", jwtTokenVerifier, isAdmin, AdminDashboardController.getAllVaultsDataHandler);
adminRouter.get("/data/notes", jwtTokenVerifier, isAdmin, AdminDashboardController.getAllNotesDataHandler);

export default adminRouter;
