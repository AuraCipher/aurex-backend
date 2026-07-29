import { Router } from "express";
import { dualAuth } from "../../service-auth/v1/serviceAuthMiddleware";
import { requireRid } from "../../service-auth/v1/requireRidMiddleware";
import { apiLimiter } from "../../../middlewares/apiRateLimit";
import {
  validateCreateNote,
  validateUpdateNote,
  validatePinNote,
  validateSearchQuery,
  validateNoteIdParam,
} from "./notesValidation";
import {
  create,
  getAll,
  getOne,
  update,
  remove,
  search,
  pin,
} from "./notesController";
import {
  renameFolder,
  deleteFolder,
  moveNotesByFolder,
  copyNotesByFolder,
} from "./notesFoldersController";
import {
  renameCategory,
  deleteCategory,
  moveNotesByCategory,
  copyNotesByCategory,
} from "./notesCategoriesController";
import { copySingleNote } from "./notesController"; // Wait, I should check where I kept copySingleNote

const notesRouter = Router();

// Every notes route requires a valid JWT + rate limit — no anonymous access
notesRouter.use(dualAuth("notes:*"), apiLimiter);

// Bulk operations — MUST be before /:id routes to prevent Express matching "folders" as an :id
notesRouter.patch("/move/folder", moveNotesByFolder);
notesRouter.patch("/move/category", moveNotesByCategory);
notesRouter.patch("/folders/rename", renameFolder);
notesRouter.patch("/categories/rename", renameCategory);
notesRouter.post("/copy/folder", copyNotesByFolder);
notesRouter.post("/copy/category", copyNotesByCategory);
notesRouter.post("/:id/copy", requireRid(req => req.params.id!.toString()), copySingleNote);
notesRouter.delete("/folders/delete", deleteFolder);
notesRouter.delete("/categories/delete", deleteCategory);

// GET /api/v1/notes/search?q=keyword  (must be above /:id to avoid collision)
notesRouter.get("/search", validateSearchQuery, search);

// GET  /api/v1/notes         — list all active notes
notesRouter.get("/", getAll);

// GET  /api/v1/notes/:id     — single note
notesRouter.get("/:id", validateNoteIdParam, requireRid(req => req.params.id!.toString()), getOne);

// POST /api/v1/notes         — create a note
notesRouter.post("/", validateCreateNote, create);

// PATCH /api/v1/notes/:id    — update fields on a note
notesRouter.patch("/:id", validateNoteIdParam, validateUpdateNote, requireRid(req => req.params.id!.toString()), update);

// DELETE /api/v1/notes/:id   — soft delete a note
notesRouter.delete("/:id", validateNoteIdParam, requireRid(req => req.params.id!.toString()), remove);

// PATCH /api/v1/notes/:id/pin — pin or unpin a note
notesRouter.patch("/:id/pin", validateNoteIdParam, validatePinNote, requireRid(req => req.params.id!.toString()), pin);

export default notesRouter;
