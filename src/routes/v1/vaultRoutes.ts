import { Router } from "express";
import { jwtTokenVerifier } from "../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { vaultLimiter } from "../../middlewares/auth/rateLimitMiddleware";
import {
  validateCreateVault,
  validateUpdateVault,
  validateSearchVault,
  validateGetAllVault,
  validateVaultIdParam,
} from "../../controllers/vault/vaultValidation";
import {
  create,
  getAll,
  getOne,
  update,
  remove,
  search,
} from "../../controllers/vault/vaultController";
import {
  bulkMoveFolder,
  bulkMoveVault,
  bulkCopyFolder,
  bulkCopyVault,
  movePasswordFolder,
  movePasswordVault,
} from "../../controllers/vault/foldersController";
import {
  bulkMoveCategory,
  bulkCopyCategory,
} from "../../controllers/vault/categoriesController";
import {
  copyPasswordEntry
} from "../../controllers/vault/foldersController"; // I put copyPasswordEntry in foldersController for consistency

const vaultRouter = Router();

// Every vault route requires JWT + stricter rate limiting (30 req / 5 min)
vaultRouter.use(jwtTokenVerifier, vaultLimiter);

// Bulk operations — MUST be before /:id
vaultRouter.patch("/bulk/move/folder", bulkMoveFolder);
vaultRouter.patch("/bulk/move/category", bulkMoveCategory);
vaultRouter.patch("/bulk/move/vault", bulkMoveVault);
vaultRouter.post("/bulk/copy/folder", bulkCopyFolder);
vaultRouter.post("/bulk/copy/category", bulkCopyCategory);
vaultRouter.post("/bulk/copy/vault", bulkCopyVault);

// Single entry move/copy — these use :id so AFTER bulk routes
vaultRouter.patch("/:id/move/folder", validateVaultIdParam, movePasswordFolder);
vaultRouter.patch("/:id/move/vault", validateVaultIdParam, movePasswordVault);
vaultRouter.post("/:id/copy", validateVaultIdParam, copyPasswordEntry);

// GET /api/v1/vault/search?q=keyword  (above /:id to avoid collision)
vaultRouter.get("/search", validateSearchVault, search);

// GET  /api/v1/vault         — list all entries (no passwords in response)
vaultRouter.get("/", validateGetAllVault, getAll);

// GET  /api/v1/vault/:id     — single entry with decrypted password
vaultRouter.get("/:id", validateVaultIdParam, getOne);

// POST /api/v1/vault         — add a password entry
vaultRouter.post("/", validateCreateVault, create);

// PATCH /api/v1/vault/:id    — update entry fields
vaultRouter.patch("/:id", validateVaultIdParam, validateUpdateVault, update);

// DELETE /api/v1/vault/:id   — hard delete (permanent, no soft delete)
vaultRouter.delete("/:id", validateVaultIdParam, remove);

export default vaultRouter;
