import { query, ValidationChain } from "express-validator";

export const securityActivityValidator = (): ValidationChain[] => [
  query("limit")
    .optional()
    .isInt({ min: 1, max: 200 })
    .withMessage("limit must be an integer between 1 and 200"),
  query("offset")
    .optional()
    .isInt({ min: 0 })
    .withMessage("offset must be a non-negative integer"),
];
