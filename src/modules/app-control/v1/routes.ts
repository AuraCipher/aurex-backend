import { Router } from "express";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { appControlLimiter } from "./appControlRateLimit";
import {
  validateExecute,
  execute,
  supportedApps,
} from "./controller";

const appControlRouter = Router();

// GET /api/v1/app-control/supported-apps — public, no JWT
// Flutter can show supported apps in the UI before sending commands
appControlRouter.get("/supported-apps", supportedApps);

// POST /api/v1/app-control/execute — JWT protected + rate limited
// Receives { app, action, params } and dispatches to the right method
appControlRouter.post(
  "/execute",
  jwtTokenVerifier,
  appControlLimiter,
  validateExecute,
  execute
);

export default appControlRouter;
