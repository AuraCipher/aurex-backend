import { Request, Response, NextFunction } from "express";
import { config } from "../../../shared/config/config";
import { pool } from "../../../shared/db/pool";
import createHttpError from "http-errors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const loginUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { identifier, password } = req.body;

    const query = `SELECT id, username, email, password_hash, first_name, last_name, first_login_completed, voice_registered, voice_lock_enabled, is_admin FROM users WHERE email = $1 OR username = $1`;

    const result = await pool.query(query, [identifier]);
    const user = result.rows[0];

    if (!user) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    if (!user.first_login_completed) {
      await pool.query(
        'UPDATE users SET first_login_completed = TRUE WHERE id = $1',
        [user.id]
      );
      // Update local object for the response
      user.first_login_completed = true;
    }

    const token = jwt.sign({ id: user.id }, config.jwt_secret, {
      expiresIn: "7d",
    });

    res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        first_login_completed: user.first_login_completed,
        voice_registered: user.voice_registered,
        voice_lock_enabled: user.voice_lock_enabled,
        is_admin: user.is_admin,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { loginUser };