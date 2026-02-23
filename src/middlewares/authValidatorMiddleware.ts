import { body, ValidationChain, validationResult } from "express-validator";
import { Request, Response, NextFunction } from "express";

export const registerValidator = (
  emailField: string,
  usernameField: string,
  passwordField: string,
  confirmPasswordField: string
): ValidationChain[] => {
  return [
    body("email")
      .trim()
      .notEmpty().withMessage("Email is required")
      .isEmail().withMessage("Invalid email format")
      .normalizeEmail(),

    body("username")
      .trim()
      .notEmpty().withMessage("Username is required")
      .isLength({ min: 3, max: 30 })
      .withMessage("Username must be 3-30 characters")
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage("Username can contain letters, numbers, underscore only"),

    body("password")
      .trim()
      .notEmpty().withMessage("Password is required")
      .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 1,
      })
      .withMessage("Password must be strong"),

    body("confirmPassowrd")
      .trim()
      .notEmpty().withMessage("Confirm password is required")
      .custom((value, { req }) => {
        if (value !== req.body[passwordField]) {
          throw new Error("Passwords do not match");
        }
        return true;
      }),
  ];
};
