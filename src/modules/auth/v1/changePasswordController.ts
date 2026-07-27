import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../../../shared/db/pool';
import createHttpError from 'http-errors';

export const changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    const { current_password, new_password, confirm_password } = req.body;

    if (!current_password || !new_password || !confirm_password) {
      return next(createHttpError(400, 'All fields are required'));
    }

    if (new_password !== confirm_password) {
      return next(createHttpError(400, 'New passwords do not match'));
    }

    if (new_password.length < 8) {
      return next(createHttpError(400, 'Password must be at least 8 characters'));
    }

    // Get current password hash
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (result.rowCount === 0) return next(createHttpError(404, 'User not found'));

    const isValid = await bcrypt.compare(current_password, result.rows[0].password_hash);
    if (!isValid) return next(createHttpError(400, 'Current password is incorrect'));

    const newHash = await bcrypt.hash(new_password, 12);
    await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, userId]);

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};
