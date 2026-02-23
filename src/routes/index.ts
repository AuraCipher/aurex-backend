import { Router } from "express";
import dashboardRouter from "./v1/dashboardRouter";    
import createUserRouter from "./v1/auth/createUserRouter";
import signInRouter from "./v1/auth/signInRouter";
import healthRouter from "./healthRouter";

const router = Router();

router.use("/api/v1/auth", signInRouter)
router.use("/api/v1/auth", createUserRouter)
router.use("/api/v1/", dashboardRouter)
router.use("/", healthRouter)

export default router;



