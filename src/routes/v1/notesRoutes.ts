import { Router } from "express";
import { jwtTokenVerifier } from "../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { apiLimiter } from "../../middlewares/auth/rateLimitMiddleware";
import {
  validateCreateNote,
  validateUpdateNote,
  validatePinNote,
  validateSearchQuery,
  validateNoteIdParam,
} from "../../controllers/notes/notesValidation";
import {
  create,
  getAll,
  getOne,
  update,
  remove,
  search,
  pin,
} from "../../controllers/notes/notesController";
import {
  renameFolder,
  deleteFolder,
  moveNotesByFolder,
  copyNotesByFolder,
} from "../../controllers/notes/notesFoldersController";
import {
  renameCategory,
  deleteCategory,
  moveNotesByCategory,
  copyNotesByCategory,
} from "../../controllers/notes/notesCategoriesController";
import { copySingleNote } from "../../controllers/notes/notesController"; // Wait, I should check where I kept copySingleNote

const notesRouter = Router();

// Every notes route requires a valid JWT + rate limit — no anonymous access
notesRouter.use(jwtTokenVerifier, apiLimiter);

// Bulk operations — MUST be before /:id routes to prevent Express matching "folders" as an :id
notesRouter.patch("/move/folder", moveNotesByFolder);
notesRouter.patch("/move/category", moveNotesByCategory);
notesRouter.patch("/folders/rename", renameFolder);
notesRouter.patch("/categories/rename", renameCategory);
notesRouter.post("/copy/folder", copyNotesByFolder);
notesRouter.post("/copy/category", copyNotesByCategory);
notesRouter.post("/:id/copy", copySingleNote);
notesRouter.delete("/folders/delete", deleteFolder);
notesRouter.delete("/categories/delete", deleteCategory);

// GET /api/v1/notes/search?q=keyword  (must be above /:id to avoid collision)
notesRouter.get("/search", validateSearchQuery, search);

// GET  /api/v1/notes         — list all active notes
notesRouter.get("/", getAll);

// GET  /api/v1/notes/:id     — single note
notesRouter.get("/:id", validateNoteIdParam, getOne);

// POST /api/v1/notes         — create a note
notesRouter.post("/", validateCreateNote, create);

// PATCH /api/v1/notes/:id    — update fields on a note
notesRouter.patch("/:id", validateNoteIdParam, validateUpdateNote, update);

// DELETE /api/v1/notes/:id   — soft delete a note
notesRouter.delete("/:id", validateNoteIdParam, remove);

// PATCH /api/v1/notes/:id/pin — pin or unpin a note
notesRouter.patch("/:id/pin", validateNoteIdParam, validatePinNote, pin);

export default notesRouter;
