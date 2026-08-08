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

    // Username comparison is case-insensitive on BOTH sides: the SQL predicate
    // (backed by users_username_lower_key, migration 038) and the row-matching
    // loop below. Without the loop also folding case, a row matched only by its
    // lowercase form would fall through and report no conflict at all.
    const result = await pool.query<{
      email: string;
      username: string;
    }>(
      `SELECT email, username
       FROM users
       WHERE email = $1 OR LOWER(username) = LOWER($2)`,
      [email, username]
    );

    if (result.rows.length === 0) {
      return next();
    }

    const requestedUsername = typeof username === "string" ? username.toLowerCase() : "";

    for (const user of result.rows) {
      if (user.email === email) {
        return next(createHttpError(409, "Email already in use"));
      }

      if (user.username?.toLowerCase() === requestedUsername) {
        return next(createHttpError(409, "Username already taken"));
      }
    }

    next();
  } catch (error) {
    next(error);
  }
};