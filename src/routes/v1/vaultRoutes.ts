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

const vaultRouter = Router();

// Every vault route requires JWT + stricter rate limiting (30 req / 5 min)
vaultRouter.use(jwtTokenVerifier, vaultLimiter);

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
