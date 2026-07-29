import { Router } from "express";
import { internalApiKeyGuard } from "./serviceAuthMiddleware";
import { issueToken, health } from "./serviceAuthController";

const internalRouter = Router();

// All internal routes require the INTERNAL_API_KEY as a bootstrap auth mechanism
internalRouter.use(internalApiKeyGuard);

// POST /api/v1/internal/token — issue a capability token
internalRouter.post("/token", issueToken);

// GET /api/v1/internal/health
internalRouter.get("/health", health);

export default internalRouter;
