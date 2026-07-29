import { Router } from "express";
import { dualAuth } from "../../service-auth/v1/serviceAuthMiddleware";
import { requireRid } from "../../service-auth/v1/requireRidMiddleware";
import { vaultLimiter } from "./vaultRateLimit";
import {
  validateCreateVault,
  validateUpdateVault,
  validateSearchVault,
  validateGetAllVault,
  validateVaultIdParam,
} from "./vaultValidation";
import {
  create,
  getAll,
  getOne,
  update,
  remove,
  search,
} from "./vaultController";
import {
  bulkMoveFolder,
  bulkMoveVault,
  bulkCopyFolder,
  bulkCopyVault,
  movePasswordFolder,
  movePasswordVault,
} from "./foldersController";
import {
  bulkMoveCategory,
  bulkCopyCategory,
} from "./categoriesController";
import {
  copyPasswordEntry
} from "./foldersController";
import { listVaults, createVault, updateVault, deleteVault } from './vaultContainerController';
import { listFolders, createFolder, updateFolder, deleteFolder } from './foldersController';
import { listCategories, createCategory, updateCategory, deleteCategory } from './categoriesController';

// ── Password Entry Router (/api/v1/vault) ──────────────────────
const vaultEntryRouter = Router();
vaultEntryRouter.use(dualAuth("vault:*"), vaultLimiter);

// Bulk operations — MUST be before /:id
vaultEntryRouter.patch("/bulk/move/folder", bulkMoveFolder);
vaultEntryRouter.patch("/bulk/move/category", bulkMoveCategory);
vaultEntryRouter.patch("/bulk/move/vault", bulkMoveVault);
vaultEntryRouter.post("/bulk/copy/folder", bulkCopyFolder);
vaultEntryRouter.post("/bulk/copy/category", bulkCopyCategory);
vaultEntryRouter.post("/bulk/copy/vault", bulkCopyVault);

// Single entry move/copy — these use :id so AFTER bulk routes
vaultEntryRouter.patch("/:id/move/folder", validateVaultIdParam, requireRid(req => req.params.id!.toString()), movePasswordFolder);
vaultEntryRouter.patch("/:id/move/vault", validateVaultIdParam, requireRid(req => req.params.id!.toString()), movePasswordVault);
vaultEntryRouter.post("/:id/copy", validateVaultIdParam, requireRid(req => req.params.id!.toString()), copyPasswordEntry);

// GET /search?q=keyword  (above /:id to avoid collision)
vaultEntryRouter.get("/search", validateSearchVault, search);

vaultEntryRouter.get("/", validateGetAllVault, getAll);
vaultEntryRouter.get("/:id", validateVaultIdParam, requireRid(req => req.params.id!.toString()), getOne);
vaultEntryRouter.post("/", validateCreateVault, create);
vaultEntryRouter.patch("/:id", validateVaultIdParam, validateUpdateVault, requireRid(req => req.params.id!.toString()), update);
vaultEntryRouter.delete("/:id", validateVaultIdParam, requireRid(req => req.params.id!.toString()), remove);

// ── Vault Container Router (/api/v1/vaults) ────────────────────
const vaultContainerRouter = Router();

vaultContainerRouter.get('/', dualAuth("vault:*"), listVaults);
vaultContainerRouter.post('/', dualAuth("vault:*"), createVault);
vaultContainerRouter.patch('/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), updateVault);
vaultContainerRouter.delete('/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), deleteVault);

vaultContainerRouter.get('/:vaultId/folders', dualAuth("vault:*"), requireRid(req => req.params.vaultId!.toString()), listFolders);
vaultContainerRouter.post('/:vaultId/folders', dualAuth("vault:*"), requireRid(req => req.params.vaultId!.toString()), createFolder);
vaultContainerRouter.patch('/:vaultId/folders/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), updateFolder);
vaultContainerRouter.delete('/:vaultId/folders/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), deleteFolder);

vaultContainerRouter.get('/:vaultId/categories', dualAuth("vault:*"), requireRid(req => req.params.vaultId!.toString()), listCategories);
vaultContainerRouter.post('/:vaultId/categories', dualAuth("vault:*"), requireRid(req => req.params.vaultId!.toString()), createCategory);
vaultContainerRouter.patch('/:vaultId/categories/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), updateCategory);
vaultContainerRouter.delete('/:vaultId/categories/:id', dualAuth("vault:*"), requireRid(req => req.params.id!.toString()), deleteCategory);

export { vaultEntryRouter, vaultContainerRouter };
