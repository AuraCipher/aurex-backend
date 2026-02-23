import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import { initORM } from "../utils/mikroOrm";
import { User } from "../models/User";

const createUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, email, password } = req.body;
    // Example: create user logic here

    const orm = await initORM();
    const userRepo = orm.em.getRepository(User);

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create and save user
    const user = userRepo.create({ username, email, password: hashedPassword });
    orm.em.persist(user);
    await orm.em.flush();

    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: {
        username,
        email,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { createUser };
