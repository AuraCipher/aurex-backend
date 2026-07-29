import { Request } from "express";

declare global {
  namespace Express {
    interface Request {
      userId?: number;
      traceId?: string;
      user?: {
        id: number;
        email: string;
        username: string;
      };
    }
  }
}
