import { Router } from "express";
import dashboardRouter from "./v1/dashboardRouter";
import createUserRouter from "./v1/auth/createUserRouter";
import loginRouter from "./v1/auth/loginRouter";
import getMeRouter from "./v1/auth/getMeRouter";
import updateProfileRouter from "./v1/auth/updateProfileRouter";
import changePasswordRouter from "./v1/auth/changePasswordRouter";
import vaultContainerRoutes from './v1/vault/vaultContainerRoutes';
import notesRouter from "./v1/notesRoutes";
import vaultRouter from "./v1/vaultRoutes";
import chatRouter from "./v1/chatRoutes";
import appControlRouter from "./v1/appControlRoutes";
import voiceRouter from "./v1/voiceRoutes";
import healthRouter from "./healthRouter";
import adminRouter from "./v1/admin/adminRouter";

const router = Router();

router.use("/api/v1/auth", loginRouter)
router.use("/api/v1/auth", createUserRouter)
router.use("/api/v1/auth", getMeRouter);
router.use("/api/v1/auth", updateProfileRouter);
router.use("/api/v1/auth", changePasswordRouter);
router.use("/api/v1/", dashboardRouter)
router.use("/api/v1/notes", notesRouter)
router.use("/api/v1/vault", vaultRouter)
router.use("/api/v1/vaults", vaultContainerRoutes)
router.use("/api/v1/chat", chatRouter)
router.use("/api/v1/app-control", appControlRouter)
router.use("/api/v1/voice", voiceRouter)
router.use("/api/v1/admin", adminRouter)
router.use("/", healthRouter)

export default router;



