import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { isDisposableEmail } from "../../../../shared/config/disposableEmailDomains";

/**
 * Reject registration when the submitted email uses a known disposable /
 * throwaway domain (code: disposable_email). Checks only the domain — no
 * network call.
 */
export const disposableEmailCheck = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { email } = req.body;
  if (email && isDisposableEmail(email)) {
    return next(
      createHttpError(400, "Disposable email addresses are not allowed", {
        code: "disposable_email",
      })
    );
  }
  next();
};