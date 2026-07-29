import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";

/**
 * Middleware factory: enforces that the capability token's rid claim
 * matches the actual resource ID being requested.
 *
 * If the token has no rid (non-resource operation like list/create),
 * the check is skipped — un-scoped tokens work everywhere.
 */
export function requireRid(extractFn: (req: Request) => string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.tokenRid) {
      return next();
    }

    const actualId = String(extractFn(req)).trim();
    const expectedId = String(req.tokenRid).trim();

    if (actualId !== expectedId) {
      return next(
        createHttpError(403, "Resource ID mismatch: token scoped to different resource")
      );
    }

    next();
  };
}
