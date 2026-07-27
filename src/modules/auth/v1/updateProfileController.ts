import { Request, Response, NextFunction } from 'express';
import { pool } from '../../../shared/db/pool';
import createHttpError from 'http-errors';

export const updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      return next(createHttpError(401, "Unauthorized: No user ID found"));
    }

    const { first_name, last_name, date_of_birth, phone_number } = req.body;

    const result = await pool.query(
      `UPDATE users SET
        first_name = COALESCE($1, first_name),
        last_name = COALESCE($2, last_name),
        date_of_birth = COALESCE($3, date_of_birth),
        phone_number = COALESCE($4, phone_number),
        updated_at = NOW()
       WHERE id = $5
       RETURNING id, username, email, first_name, last_name, date_of_birth, phone_number, voice_registered, created_at`,
      [first_name || null, last_name || null, date_of_birth || null, phone_number || null, userId]
    );

    if (result.rowCount === 0) {
      return next(createHttpError(404, "User not found"));
    }

    res.json({ success: true, user: result.rows[0] });
  } catch (error) {
    next(error);
  }
};
