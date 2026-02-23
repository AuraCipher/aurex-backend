import { Router } from "express";
import { signIn } from "../../../controllers/signInController";

const signInRouter = Router();

signInRouter.get("/login", signIn);

export default signInRouter;