import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { pool } from "../../config/database";

const isAdmin = async (req: Request, res: Response, next: NextFunction) => {
  const userId = req.userId;

  if (!userId) {
    return next(createHttpError(401, "Unauthorized: User ID missing."));
  }

  try {
    const { rows } = await pool.query("SELECT is_admin FROM users WHERE id = $1", [userId]);

    if (rows.length === 0 || !rows[0].is_admin) {
      return next(createHttpError(403, "Forbidden: Admin privileges required."));
    }

    next();
  } catch (error) {
    next(error);
  }
};

export { isAdmin };
