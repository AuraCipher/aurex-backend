import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  createEntry,
  getAllEntries,
  getEntryById,
  updateEntry,
  deleteEntry,
  searchEntries,
} from "./vaultService";
import { decrypt } from "../../utils/encryption";

// ── Create Entry ────────────────────────────────────────────

const create = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { site_name, username, vault_username, vault_email, password, confirm_password, site_url, folder, category, notes, vault_id } = req.body;

    const entryFromDb = await createEntry(userId, {
      site_name,
      username,
      vault_username,
      vault_email,
      password,
      confirm_password,
      site_url,
      folder,
      category,
      notes,
      vault_id,
    });

    // Strip encrypted_password from the response — never expose cipher text
    const { encrypted_password: _stripped, ...safeEntry } = entryFromDb;

    res.status(201).json({
      success: true,
      data: safeEntry,
    });
  } catch (error) {
    next(error);
  }
};

// ── Get All Entries (safe list) ─────────────────────────────

const getAll = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const vaultId = req.query.vault_id ? Number(req.query.vault_id) : undefined;

    // Service already SELECTs only safe columns — no encrypted_password
    const entriesFromDb = await getAllEntries(userId, vaultId);

    res.status(200).json({
      success: true,
      data: entriesFromDb,
    });
  } catch (error) {
    next(error);
  }
};

// ── Get Single Entry (with decrypted password) ──────────────

const getOne = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const entryId = Number(req.params.id);

    const entryFromDb = await getEntryById(entryId, userId);

    if (!entryFromDb) {
      return next(createHttpError(404, "Vault entry not found"));
    }

    // Decrypt the password on the fly — never stored decrypted anywhere
    const decryptedPassword = decrypt(entryFromDb.encrypted_password);

    // Return all fields with plaintext password instead of cipher text
    const { encrypted_password: _stripped, ...safeFields } = entryFromDb;

    res.status(200).json({
      success: true,
      data: {
        ...safeFields,
        password: decryptedPassword,
      },
    });
  } catch (error) {
    next(error);
  }
};

// ── Update Entry ────────────────────────────────────────────

const update = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const entryId = Number(req.params.id);
    const { site_name, username, vault_username, vault_email, password, confirm_password, site_url, folder, category, notes, vault_id } = req.body;

    const updatedEntry = await updateEntry(entryId, userId, {
      site_name,
      username,
      vault_username,
      vault_email,
      password,
      confirm_password,
      site_url,
      folder,
      category,
      notes,
      vault_id,
    });

    if (!updatedEntry) {
      return next(createHttpError(404, "Vault entry not found"));
    }

    // Strip encrypted_password from update response
    const { encrypted_password: _stripped, ...safeEntry } = updatedEntry;

    res.status(200).json({
      success: true,
      data: safeEntry,
    });
  } catch (error) {
    next(error);
  }
};

// ── Hard Delete ─────────────────────────────────────────────

const remove = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const entryId = Number(req.params.id);

    const deletedEntry = await deleteEntry(entryId, userId);

    if (!deletedEntry) {
      return next(createHttpError(404, "Vault entry not found"));
    }

    res.status(200).json({
      success: true,
      data: { message: "Vault entry permanently deleted" },
    });
  } catch (error) {
    next(error);
  }
};

// ── Search by site_name ─────────────────────────────────────

const search = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const keyword = req.query.q as string;
    const vaultId = req.query.vault_id ? Number(req.query.vault_id) : undefined;

    // Service already SELECTs only safe columns — no encrypted_password
    const entriesFromDb = await searchEntries(userId, keyword, vaultId);

    res.status(200).json({
      success: true,
      data: entriesFromDb,
    });
  } catch (error) {
    next(error);
  }
};

export { create, getAll, getOne, update, remove, search };

// POST /api/v1/vault/:id/copy
export const copyPasswordEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const passwordId = parseInt(req.params.id);
    const { folder, category, vault_id } = req.body;
    const newEntry = await copyPassword(userId, passwordId, { folder, category, vault_id });
    if (!newEntry) { res.status(404).json({ message: 'Password not found' }); return; }
    res.status(201).json({ success: true, data: newEntry });
  } catch (err) { next(err); }
};

// PATCH /api/v1/vault/:id/move/folder
export const movePasswordFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const passwordId = parseInt(req.params.id);
    const { to_folder } = req.body;
    if (!to_folder) { res.status(400).json({ message: 'to_folder is required' }); return; }
    const entry = await movePasswordToFolder(userId, passwordId, to_folder);
    if (!entry) { res.status(404).json({ message: 'Password not found' }); return; }
    res.json({ success: true, data: entry });
  } catch (err) { next(err); }
};

// PATCH /api/v1/vault/:id/move/vault
export const movePasswordVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const passwordId = parseInt(req.params.id);
    const { to_vault_id } = req.body;
    if (!to_vault_id) { res.status(400).json({ message: 'to_vault_id is required' }); return; }
    const entry = await movePasswordToVault(userId, passwordId, Number(to_vault_id));
    if (!entry) { res.status(404).json({ message: 'Password not found' }); return; }
    res.json({ success: true, data: entry });
  } catch (err) { next(err); }
};

// PATCH /api/v1/vault/bulk/move/folder
export const bulkMoveFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { vault_id, from_folder, to_folder } = req.body;
    if (!vault_id || !from_folder || !to_folder) { res.status(400).json({ message: 'vault_id, from_folder, to_folder required' }); return; }
    const count = await bulkMovePasswordsByFolder(userId, Number(vault_id), from_folder, to_folder);
    res.json({ success: true, data: { moved: count } });
  } catch (err) { next(err); }
};

// PATCH /api/v1/vault/bulk/move/category
export const bulkMoveCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { vault_id, from_category, to_category } = req.body;
    if (!vault_id || !from_category || !to_category) { res.status(400).json({ message: 'vault_id, from_category, to_category required' }); return; }
    const count = await bulkMovePasswordsByCategory(userId, Number(vault_id), from_category, to_category);
    res.json({ success: true, data: { moved: count } });
  } catch (err) { next(err); }
};

// PATCH /api/v1/vault/bulk/move/vault
export const bulkMoveVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_vault_id, to_vault_id } = req.body;
    if (!from_vault_id || !to_vault_id) { res.status(400).json({ message: 'from_vault_id and to_vault_id required' }); return; }
    const count = await bulkMovePasswordsToVault(userId, Number(from_vault_id), Number(to_vault_id));
    res.json({ success: true, data: { moved: count } });
  } catch (err) { next(err); }
};

// POST /api/v1/vault/bulk/copy/folder
export const bulkCopyFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { vault_id, from_folder, to_folder } = req.body;
    if (!vault_id || !from_folder || !to_folder) { res.status(400).json({ message: 'vault_id, from_folder, to_folder required' }); return; }
    const count = await bulkCopyPasswordsByFolder(userId, Number(vault_id), from_folder, to_folder);
    res.status(201).json({ success: true, data: { copied: count } });
  } catch (err) { next(err); }
};

// POST /api/v1/vault/bulk/copy/vault
export const bulkCopyVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_vault_id, to_vault_id } = req.body;
    if (!from_vault_id || !to_vault_id) { res.status(400).json({ message: 'from_vault_id and to_vault_id required' }); return; }
    const count = await bulkCopyPasswordsToVault(userId, Number(from_vault_id), Number(to_vault_id));
    res.status(201).json({ success: true, data: { copied: count } });
  } catch (err) { next(err); }
};
