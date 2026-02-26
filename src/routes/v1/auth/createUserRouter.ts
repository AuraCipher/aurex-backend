import { Router } from "express";
import { createUser } from "../../../controllers/auth/createUserController";
import { registerValidator } from "../../../middlewares/auth/authValidatorMiddleware";
import { validateRequest } from "../../../middlewares/auth/validateRequestMiddleWare";
import { checkUserUnique } from "../../../middlewares/auth/dbCheckMiddleWare"
import { registerLimiter } from "../../../middlewares/auth/rateLimitMiddleware";

const createUserRouter = Router();

createUserRouter.post(
    "/createUser", 
    registerLimiter,
    registerValidator(),
    validateRequest,
    checkUserUnique,
    createUser);

export default createUserRouter;