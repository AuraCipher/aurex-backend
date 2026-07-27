import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import createHttpError from "http-errors";
import { config } from "../../../../shared/config/config";

const jwtTokenVerifier = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(createHttpError(401, "Access denied. No token provided."));
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return next(createHttpError(401, "Access denied. Malformed token."));
  }


  try {
    const decoded = jwt.verify(token as string, config.jwt_secret) as { id: number };
    req.userId = decoded.id;

    next();
  } catch (error) {
    return next(createHttpError(401, "Invalid or expired token."));
  }
};

export { jwtTokenVerifier };