import { Request, Response, NextFunction } from 'express';
import { pool } from '../../config/database';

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
