import { Router } from "express";
import { createUser } from "../../../controllers/auth/createUserController";
import { registerValidator } from "../../../middlewares/auth/authValidatorMiddleware";
import { validateRequest } from "../../../middlewares/auth/validateRequestMiddleWare";
import { checkUserUnique } from "../../../middlewares/auth/dbCheckMiddleWare"

const createUserRouter = Router();

createUserRouter.post(
    "/createUser", 
    registerValidator(),
    validateRequest,
    checkUserUnique,
    createUser);

export default createUserRouter;