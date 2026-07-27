import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../../../shared/db/pool';

// GET /api/v1/vaults — list all vaults for user
export const listVaults = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const result = await pool.query(
      `SELECT v.id, v.name, v.description, v.master_username, v.color, v.icon,
              v.created_at, v.updated_at,
              COUNT(p.id)::int AS password_count
       FROM vaults v
       LEFT JOIN passwords p ON p.vault_id = v.id
       WHERE v.user_id = $1
       GROUP BY v.id
       ORDER BY v.created_at ASC`,
      [userId]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) { next(error); }
};

// POST /api/v1/vaults — create vault
export const createVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const { name, description, master_username, master_password, color, icon } = req.body;

    if (!name || name.trim().length === 0) {
      res.status(400).json({ success: false, message: 'Vault name is required' });
      return;
    }

    let masterPasswordHash = null;
    if (master_password) {
      masterPasswordHash = await bcrypt.hash(master_password, 10);
    }

    const result = await pool.query(
      `INSERT INTO vaults (user_id, name, description, master_username, master_password_hash, color, icon)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, description, master_username, color, icon, created_at`,
      [userId, name.trim(), description || null, master_username || null, masterPasswordHash, color || '#6C63FF', icon || 'lock']
    );

    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// PATCH /api/v1/vaults/:id — update vault
export const updateVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.id as string);
    const { name, description, master_username, color, icon } = req.body;

    const result = await pool.query(
      `UPDATE vaults SET
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        master_username = COALESCE($3, master_username),
        color = COALESCE($4, color),
        icon = COALESCE($5, icon),
        updated_at = NOW()
       WHERE id = $6 AND user_id = $7
       RETURNING id, name, description, master_username, color, icon, updated_at`,
      [name || null, description || null, master_username || null, color || null, icon || null, vaultId, userId]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, message: 'Vault not found' });
      return;
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) { next(error); }
};

// DELETE /api/v1/vaults/:id — delete vault (cascades to passwords)
export const deleteVault = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId as number;
    const vaultId = parseInt(req.params.id as string);

    const result = await pool.query(
      'DELETE FROM vaults WHERE id = $1 AND user_id = $2 RETURNING id',
      [vaultId, userId]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ success: false, message: 'Vault not found' });
      return;
    }

    res.json({ success: true, message: 'Vault deleted successfully' });
  } catch (error) { next(error); }
};
