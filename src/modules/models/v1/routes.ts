import { Router } from "express";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { modelsLimiter } from "./modelsRateLimit";
import { listModels, getModelById } from "./controller";

const modelsRouter = Router();

// GET /api/v1/ai/models — JWT protected + rate limited
// Full local-AI model catalog consumed by the Flutter app's model manager.
modelsRouter.get("/", jwtTokenVerifier, modelsLimiter, listModels);

// GET /api/v1/ai/models/:id — single catalog entry (same guards).
// NOTE: /:id/download (prompt 02) is registered BEFORE this route in prompt 02
// so that Express does not treat "download" as an :id match.
modelsRouter.get("/:id", jwtTokenVerifier, modelsLimiter, getModelById);

export default modelsRouter;
