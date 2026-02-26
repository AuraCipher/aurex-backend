import { Router } from "express";
import { loginUser } from "../../../controllers/auth/loginUserController";

const loginRouter = Router();

loginRouter.post("/login", loginUser);

export default loginRouter;