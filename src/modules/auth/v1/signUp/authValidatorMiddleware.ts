import { body, ValidationChain, validationResult } from "express-validator";

export const registerValidator = (): ValidationChain[] => {
  return [
    body("first_name")
      .trim()
      .notEmpty()
      .withMessage("First name is required")
      .isLength({ min: 3, max: 30 })
      .withMessage("First name must be 3-30 letters")
      .matches(/^[a-zA-Z]+$/)
      .withMessage("First name can contain only letters"),
    
    body("last_name")
      .trim()
      .notEmpty()
      .withMessage("Last name is required")
      .isLength({ min: 3, max: 30 })
      .withMessage("Last name must be 3-30 letters")
      .matches(/^[a-zA-Z]+$/)
      .withMessage("Last name can contain only letters"),

    body("email")
      .trim()
      .notEmpty()
      .withMessage("Email is required")
      .isEmail()
      .withMessage("Invalid email format")
      .normalizeEmail(),

    body("username")
      .trim()
      .notEmpty()
      .withMessage("Username is required")
      .isLength({ min: 3, max: 30 })
      .withMessage("Username must be 3-30 characters")
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage("Username can contain letters, numbers, underscore only"),

    body("password")
      .trim()
      .notEmpty()
      .withMessage("Password is required")
      .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 1,
      })
      .withMessage("Password must be strong"),

    body("confirmPassword")
      .trim()
      .custom((value, { req }) => value === req.body.password)
      .withMessage("Passwords do not match"),

    body("accepted_terms")
      .exists()
      .withMessage("You must accept the terms of service")
      .custom((value) => value === true || value === "true")
      .withMessage("You must accept the terms of service to register")
  ];
};
