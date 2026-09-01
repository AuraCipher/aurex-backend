import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { config } from "../../../shared/config/config";
import {
  MODELS_CATALOG,
  findModelById,
  type ModelCatalogEntry,
} from "./modelsCatalog";

/**
 * Shape returned to clients. Adds the fully-qualified downloadUrl (prompt 02
 * endpoint) on top of the catalog entry so the app never constructs URLs.
 */
interface ModelCatalogEntryResponse extends ModelCatalogEntry {
  downloadUrl: string;
}

const toResponse = (entry: ModelCatalogEntry): ModelCatalogEntryResponse => ({
  ...entry,
  downloadUrl: `${config.backend_public_base_url}/api/v1/ai/models/${entry.id}/download.litertlm`,
});

// ── GET /ai/models — full catalog ─────────────────────────────

export const listModels = (
  _req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    res.status(200).json({
      success: true,
      data: MODELS_CATALOG.map(toResponse),
    });
  } catch (error) {
    next(error);
  }
};

// ── GET /ai/models/:id — single entry ─────────────────────────

export const getModelById = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    const { id } = req.params;
    if (typeof id !== "string" || id.length === 0 || id.length > 128) {
      throw createHttpError(400, "Invalid model id");
    }

    const entry = findModelById(id);
    if (!entry) {
      throw createHttpError(404, `Unknown model id: ${id}`);
    }

    res.status(200).json({ success: true, data: toResponse(entry) });
  } catch (error) {
    next(error);
  }
};
