import { Router } from "express";
import dashboardRouter from "./dashboardRouter";    
import createUserRouter from "./auth/createUser";
import signInRouter from "./auth/signIn";
import healthRouter from "./healthRouter";

const router = Router();

router.use("/api/v1/auth", signInRouter)
router.use("/api/v1/auth", createUserRouter)
router.use("/api/v1/", dashboardRouter)
router.use("/", healthRouter)

export default router;



