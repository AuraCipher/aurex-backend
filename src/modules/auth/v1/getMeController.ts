import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import createHttpError from "http-errors";

const getMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = `
      SELECT id, username, email, first_name, last_name, date_of_birth, phone_number,
             voice_registered, voice_lock_enabled, first_login_completed, created_at
      FROM users
      WHERE id = $1
    `;

    const result = await pool.query(query, [req.userId]);
    const user = result.rows[0];

    if (!user) {
      return next(createHttpError(404, "User not found."));
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    next(error);
  }
};

export { getMe };