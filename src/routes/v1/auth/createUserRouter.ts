import { Router } from "express";
import { createUser } from "../../../controllers/auth/createUserController";
import { registerValidator } from "../../../middlewares/auth/signUp/authValidatorMiddleware";
import { validateRequest } from "../../../middlewares/auth/signUp/validateRequestMiddleWare";
import { checkUserUnique } from "../../../middlewares/auth/signUp/dbCheckMiddleWare"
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