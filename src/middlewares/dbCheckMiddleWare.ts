// src/middlewares/dbCheckMiddleware.ts
import { Request, Response, NextFunction } from "express";
import { initORM } from "../utils/mikroOrm"; 
import { User } from "../models/User";
import createHttpError from "http-errors";

export const checkUserUnique = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, username } = req.body;
    const orm = await initORM();
    const userRepo = orm.em.getRepository(User);

    const existingUser = await userRepo.findOne({ 
      $or: [{ email }, { username }] 
    });

    if (existingUser) {
      if (existingUser.email === email) {
        return next(createHttpError(400, "Email already in use"));
      }
      if (existingUser.username === username) {
        return next(createHttpError(400, "Username already taken"));
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};