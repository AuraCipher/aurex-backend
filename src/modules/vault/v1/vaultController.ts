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
import { decrypt } from "../../../shared/encryption/encryption";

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
