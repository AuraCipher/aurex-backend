import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { emailReputation } from "../../microservices";
import { logEvent } from "../../../../shared/activity-log/service";

/**
 * Reject registration when the submitted email is disposable or cannot be
 * verified (codes: disposable_email, invalid_email). Never blocks on
 * provider failure — degrades to the legacy domain-list check, and on any
 * unexpected error warn-allows so registration is never regressed.
 */
export const emailReputationCheck = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { email } = req.body;
  if (!email) {
    return next();
  }

  try {
    const result = await emailReputation.check(email);
    console.info(
      `[email-reputation] source=${result.source} disposable=${result.isDisposable} isValid=${result.isValid}` +
        (result.deliverabilityScore !== null
          ? ` score=${result.deliverabilityScore}`
          : "")
    );
    if (result.isDisposable) {
      void logEvent({
        userId: null,
        eventType: "registration.blocked",
        category: "registration",
        outcome: "blocked",
        metadata: { email },
      });
      return next(
        createHttpError(400, "Disposable email addresses are not allowed", {
          code: "disposable_email",
        })
      );
    }
    if (!result.isValid) {
      void logEvent({
        userId: null,
        eventType: "registration.blocked",
        category: "registration",
        outcome: "blocked",
        metadata: { email },
      });
      return next(
        createHttpError(400, "Email address could not be verified", {
          code: "invalid_email",
        })
      );
    }
    next();
  } catch {
    next();
  }
};