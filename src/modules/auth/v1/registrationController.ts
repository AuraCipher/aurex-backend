import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import bcrypt from "bcryptjs";

const createUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    //when body reaches, it already passed through validator dbcheck middlewares
    const { first_name, last_name, username, email, password, date_of_birth } = req.body;

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `
      INSERT INTO users(first_name, last_name, username,email,password_hash,date_of_birth)
      VALUES($1,$2,$3,$4,$5,$6)
      RETURNING id, username, email, created_at`, [first_name, last_name, username, email, hashedPassword,date_of_birth]
    );
    const newUser = result.rows[0];
    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        createdAt: newUser.created_at,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { createUser };
