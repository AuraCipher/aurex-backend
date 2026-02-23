import { Router } from "express";
import { createUser } from "../../../controllers/createUserController";

const createUserRouter = Router();

createUserRouter.get("/createUser", createUser);

export default createUserRouter;