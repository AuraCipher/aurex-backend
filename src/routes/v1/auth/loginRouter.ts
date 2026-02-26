import { Router } from "express";
import { loginUser } from "../../../controllers/auth/loginUserController";
import { loginLimiter } from "../../../middlewares/auth/rateLimitMiddleware";

const loginRouter = Router();

loginRouter.post("/login", loginLimiter ,loginUser);

export default loginRouter;