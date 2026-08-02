import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { isBreached } from "../../../../shared/config/pwnedPasswords";

/**
 * Reject registration when the submitted password has appeared in a known
 * breach (HIBP k-anonymity check, code: password_breached). On an HIBP
 * outage or network failure this warn-allows so registration is not blocked.
 */
export const breachedPasswordCheck = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { password } = req.body;
  if (!password) {
    return next();
  }

  try {
    const breached = await isBreached(password);
    if (breached) {
      return next(
        createHttpError(
          400,
          "This password has appeared in a known data breach. Please choose a different one.",
          { code: "password_breached" }
        )
      );
    }
  } catch {
    // warn-allow on unexpected outage — never block registration on HIBP.
  }

  next();
};