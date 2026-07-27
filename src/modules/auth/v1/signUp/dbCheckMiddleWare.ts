import { Request, Response, NextFunction } from "express";
import { pool } from "../../../../shared/db/pool";
import createHttpError from "http-errors";

export const checkUserUnique = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, username } = req.body;

    const result = await pool.query<{
      email: string;
      username: string;
    }>(
      `SELECT email, username
       FROM users
       WHERE email = $1 OR username = $2`,
      [email, username]
    );

    if (result.rows.length === 0) {
      return next();
    }

    for (const user of result.rows) {
      if (user.email === email) {
        return next(createHttpError(409, "Email already in use"));
      }

      if (user.username === username) {
        return next(createHttpError(409, "Username already taken"));
      }
    }

    next();
  } catch (error) {
    next(error);
  }
};