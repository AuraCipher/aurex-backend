import { Router } from "express";
import { jwtTokenVerifier } from "../../auth/v1/signIn/jwtTokenVerifierMiddleware";
import { modelsLimiter, modelDownloadLimiter } from "./modelsRateLimit";
import { listModels, getModelById } from "./controller";
import {
  headModelDownload,
  downloadModel,
} from "./downloadController";

const modelsRouter = Router();

// GET /api/v1/ai/models — JWT protected + rate limited
// Full local-AI model catalog consumed by the Flutter app's model manager.
modelsRouter.get("/", jwtTokenVerifier, modelsLimiter, listModels);

// GET /api/v1/ai/models/:id — single catalog entry (same guards).
modelsRouter.get("/:id", jwtTokenVerifier, modelsLimiter, getModelById);

// ── Download proxy (prompt 02) ──────────────────────────────────────────────
// NOTE: "/:id/download" MUST be registered BEFORE any bare "/:id"-style route
// that could shadow it. Express matches in registration order; the catalog's
// "/:id" above only matches single segments, so no conflict exists today —
// this ordering note is here to keep it that way.

// HEAD /api/v1/ai/models/:id/download.litertlm — metadata for resumable
// clients (flutter_gemma probes size/range support before streaming).
// Explicit .head() so it does NOT swallow the GET below (Express maps HEAD
// onto GET routes). Cheap probe → JWT only, does not consume the daily
// download budget.
// Accepts both /download and /download.litertlm for backward compatibility.
modelsRouter.head(
  "/:id/download.litertlm",
  jwtTokenVerifier,
  headModelDownload
);
modelsRouter.head(
  "/:id/download",
  jwtTokenVerifier,
  headModelDownload
);

// GET /api/v1/ai/models/:id/download.litertlm — authenticated cache-first
// proxy with HTTP Range passthrough (resume support). Streams bytes; never
// buffers. The .litertlm extension ensures flutter_gemma saves the file with
// the correct extension for the LiteRT-LM runtime.
modelsRouter.get(
  "/:id/download.litertlm",
  jwtTokenVerifier,
  modelDownloadLimiter,
  downloadModel
);
modelsRouter.get(
  "/:id/download",
  jwtTokenVerifier,
  modelDownloadLimiter,
  downloadModel
);

export default modelsRouter;
