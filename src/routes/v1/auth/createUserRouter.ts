import { Router } from "express";
import { createUser } from "../../../controllers/createUserController";
import { registerValidator } from "../../../middlewares/authValidatorMiddleware";
import { validateRequest } from "../../../middlewares/validateRequestMiddleWare";
import { checkUserUnique } from "../../../middlewares/dbCheckMiddleWare"

const createUserRouter = Router();

createUserRouter.get(
    "/createUser", 
    registerValidator("email", "username", "password", "confirmPassword"),
    validateRequest,
    checkUserUnique,
    createUser);

export default createUserRouter;