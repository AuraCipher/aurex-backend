import { Request } from "express";

declare global {
  namespace Express {
    interface Request {
      userId?: number;
      traceId?: string;
      tokenRid?: string | undefined;
      user?: {
        id: number;
        email: string;
        username: string;
      };
    }
  }
}
