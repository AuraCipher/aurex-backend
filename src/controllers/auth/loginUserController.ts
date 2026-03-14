import { Request, Response, NextFunction } from "express";
import { config } from "../../config/config";
import { pool } from "../../config/database";
import createHttpError from "http-errors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const loginUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    const query = `SELECT id, username, email, password_hash, first_login_completed, voice_registered FROM users WHERE email = $1`;

    const result = await pool.query(query, [email]);
    const user = result.rows[0];

    if (!user) {
      return next(createHttpError(401, "Invalid email or password"));
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      return next(createHttpError(401, "Invalid email or password"));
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
        email: user.email,
        first_login_completed: user.first_login_completed,
        voice_registered: user.voice_registered,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { loginUser };