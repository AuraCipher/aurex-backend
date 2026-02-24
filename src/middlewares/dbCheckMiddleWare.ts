import { Request, Response, NextFunction } from "express";
// import { User } from "../models/User";
import createHttpError from "http-errors";

export const checkUserUnique = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, username } = req.body;
    
    next();
  } catch (err) {
    next(err);
  }
};