import { Router } from "express";
import dashboardRouter from "./v1/dashboardRouter";    
import createUserRouter from "./v1/auth/createUserRouter";
import loginRouter from "./v1/auth/loginRouter";
import getMeRouter from "./v1/auth/getMeRouter";
import healthRouter from "./healthRouter";

const router = Router();

router.use("/api/v1/auth", loginRouter)
router.use("/api/v1/auth", createUserRouter)
router.use("/api/v1/auth", getMeRouter);   
router.use("/api/v1/", dashboardRouter)
router.use("/", healthRouter)

export default router;



