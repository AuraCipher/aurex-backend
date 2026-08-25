import { Router } from "express";
import healthRouter from "./healthRouter";
import dashboardRouter from "../modules/dashboard/v1/routes";
import authRouter from "../modules/auth/v1/routes";
import { vaultEntryRouter, vaultContainerRouter } from "../modules/vault/v1/routes";
import notesRouter from "../modules/notes/v1/routes";
import chatRouter from "../modules/chat/v1/routes";
import appControlRouter from "../modules/app-control/v1/routes";
import voiceRouter from "../modules/voice/v1/routes";
import adminRouter from "../modules/admin/v1/routes";
import modelsRouter from "../modules/models/v1/routes";
import internalRouter from "../modules/service-auth/v1/serviceAuthRoutes";

const router = Router();

router.use("/api/v1/auth", authRouter)
router.use("/api/v1/", dashboardRouter)
router.use("/api/v1/notes", notesRouter)
router.use("/api/v1/vault", vaultEntryRouter)
router.use("/api/v1/vaults", vaultContainerRouter)
router.use("/api/v1/chat", chatRouter)
router.use("/api/v1/app-control", appControlRouter)
router.use("/api/v1/voice", voiceRouter)
router.use("/api/v1/ai/models", modelsRouter)
router.use("/api/v1/admin", adminRouter)
router.use("/api/v1/internal", internalRouter)
router.use("/", healthRouter)

export default router;
