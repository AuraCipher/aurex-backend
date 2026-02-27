import { Router } from "express";
import { jwtTokenVerifier } from "../../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { getMe } from "../../../controllers/auth/getMeController";

const getMeRouter = Router();

getMeRouter.get("/me", jwtTokenVerifier, getMe);

export default getMeRouter;