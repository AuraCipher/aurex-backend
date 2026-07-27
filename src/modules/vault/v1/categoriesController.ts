import { Request, Response, NextFunction } from 'express';
import { pool } from '../../../shared/db/pool';
import { bulkMovePasswordsByCategory, bulkCopyPasswordsByCategory } from './vaultCategoriesService';

// GET /api/v1/vaults/:vaultId/categories
export const listCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.vaultId as string);
    const result = await pool.query(
      'SELECT * FROM vault_categories WHERE user_id = $1 AND vault_id = $2 ORDER BY name ASC',
      [userId, vaultId]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) { next(error); }
};

// POST /api/v1/vaults/:vaultId/categories
export const createCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.vaultId as string);
    const { name } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Name required' });
      return;
    }
    const result = await pool.query(
      'INSERT INTO vault_categories (user_id, vault_id, name) VALUES ($1, $2, $3) RETURNING *',
      [userId, vaultId, name.trim()]
    );
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// DELETE /api/v1/vaults/:vaultId/categories/:id
export const deleteCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const categoryId = parseInt(req.params.id as string);
    await pool.query('DELETE FROM vault_categories WHERE id = $1 AND user_id = $2', [categoryId, userId]);
    res.json({ success: true, message: 'Category deleted' });
  } catch (error) { next(error); }
};

// PATCH /api/v1/vaults/:vaultId/categories/:id
export const updateCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const categoryId = parseInt(req.params.id as string);
    const { name } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Name required' });
      return;
    }
    const result = await pool.query(
      'UPDATE vault_categories SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
      [name.trim(), categoryId, userId]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ success: false, message: 'Category not found' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// ── Password Move/Copy Logic (Bulk by Category) ─────────────

// PATCH /api/v1/vault/bulk/move/category
export const bulkMoveCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { vault_id, from_category, to_category } = req.body;
    if (!vault_id || !from_category || !to_category) {
      res.status(400).json({ message: 'vault_id, from_category, to_category required' });
      return;
    }
    const count = await bulkMovePasswordsByCategory(userId, Number(vault_id), from_category, to_category);
    res.json({ success: true, data: { moved: count } });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/vault/bulk/copy/category
export const bulkCopyCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { vault_id, from_category, to_category } = req.body;
    if (!vault_id || !from_category || !to_category) {
      res.status(400).json({ message: 'vault_id, from_category, to_category required' });
      return;
    }
    const count = await bulkCopyPasswordsByCategory(userId, Number(vault_id), from_category, to_category);
    res.status(201).json({ success: true, data: { copied: count } });
  } catch (err) {
    next(err);
  }
};
