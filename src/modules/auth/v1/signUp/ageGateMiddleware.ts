import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { MIN_AGE_MESSAGE, MINIMUM_REGISTRATION_AGE, computeAge } from "../../../../shared/config/registrationPolicy";

/**
 * Reject registration when a date_of_birth is provided and it indicates the
 * user is younger than MINIMUM_REGISTRATION_AGE (code: underage). When no
 * date_of_birth is supplied the gate passes — DOB is an optional profile field.
 */
export const ageGate = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { date_of_birth } = req.body;
  if (!date_of_birth) {
    return next();
  }

  const birthDate = new Date(date_of_birth);
  if (Number.isNaN(birthDate.getTime())) {
    return next(
      createHttpError(400, "Invalid date_of_birth", { code: "underage" })
    );
  }

  if (computeAge(birthDate) < MINIMUM_REGISTRATION_AGE) {
    return next(
      createHttpError(400, MIN_AGE_MESSAGE, { code: "underage" })
    );
  }

  next();
};