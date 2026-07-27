import { Request, Response, NextFunction } from 'express';
import { pool } from '../../../shared/db/pool';
import {
  movePasswordToFolder,
  movePasswordToVault,
  bulkMovePasswordsByFolder,
  bulkMovePasswordsToVault,
  bulkCopyPasswordsByFolder,
  bulkCopyPasswordsToVault,
  copyPassword
} from './vaultFoldersService';

// GET /api/v1/vaults/:vaultId/folders
export const listFolders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.vaultId as string);
    const result = await pool.query(
      'SELECT * FROM vault_folders WHERE user_id = $1 AND vault_id = $2 ORDER BY name ASC',
      [userId, vaultId]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) { next(error); }
};

// POST /api/v1/vaults/:vaultId/folders
export const createFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.vaultId as string);
    const { name } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Name required' });
      return;
    }
    const result = await pool.query(
      'INSERT INTO vault_folders (user_id, vault_id, name) VALUES ($1, $2, $3) RETURNING *',
      [userId, vaultId, name.trim()]
    );
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// DELETE /api/v1/vaults/:vaultId/folders/:id
export const deleteFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const folderId = parseInt(req.params.id as string);
    await pool.query('DELETE FROM vault_folders WHERE id = $1 AND user_id = $2', [folderId, userId]);
    res.json({ success: true, message: 'Folder deleted' });
  } catch (error) { next(error); }
};

// PATCH /api/v1/vaults/:vaultId/folders/:id
export const updateFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const folderId = parseInt(req.params.id as string);
    const { name } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Name required' });
      return;
    }
    const result = await pool.query(
      'UPDATE vault_folders SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
      [name.trim(), folderId, userId]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, message: 'Folder not found' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// ── Password Move/Copy Logic ────────────────────────────────

// PATCH /api/v1/vault/:id/move/folder
export const movePasswordFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const passwordId = parseInt(req.params.id as string);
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
    const passwordId = parseInt(req.params.id as string);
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

// POST /api/v1/vault/:id/copy
export const copyPasswordEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const passwordId = parseInt(req.params.id as string);
    const overrides = req.body; // { folder, category, vault_id }
    const entry = await copyPassword(userId, passwordId, overrides);
    if (!entry) { res.status(404).json({ message: 'Password not found' }); return; }
    res.status(201).json({ success: true, data: entry });
  } catch (err) { next(err); }
};
