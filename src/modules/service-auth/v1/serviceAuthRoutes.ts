import { Router } from "express";
import { internalApiKeyGuard } from "./serviceAuthMiddleware";
import { issueToken, health } from "./serviceAuthController";
import { tokenLimiter } from "./serviceAuthRateLimit";

const internalRouter = Router();

// All internal routes require the INTERNAL_API_KEY as a bootstrap auth mechanism
internalRouter.use(internalApiKeyGuard);

// POST /api/v1/internal/token — issue a capability token.
// Dedicated per-IP rate limit on top of the controller's IP allowlist, scope
// allowlist, and end-user-JWT identity checks. /health is intentionally NOT
// rate-limited (pollers could trip the token bucket).
internalRouter.post("/token", tokenLimiter, issueToken);

// GET /api/v1/internal/health
internalRouter.get("/health", health);

export default internalRouter;
