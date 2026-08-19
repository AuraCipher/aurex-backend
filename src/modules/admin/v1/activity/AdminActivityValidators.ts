import { query, ValidationChain } from "express-validator";

export const adminActivityValidator = (): ValidationChain[] => [
  query("limit")
    .optional()
    .isInt({ min: 1, max: 200 })
    .withMessage("limit must be an integer between 1 and 200"),
  query("offset")
    .optional()
    .isInt({ min: 0 })
    .withMessage("offset must be a non-negative integer"),
  query("userId").optional().isInt({ min: 1 }).withMessage("userId must be a positive integer"),
  query("eventType").optional().trim().notEmpty().withMessage("eventType must not be empty"),
  query("category")
    .optional()
    .isIn(["registration", "login", "device", "recovery", "security", "otp"])
    .withMessage("invalid category"),
  query("outcome")
    .optional()
    .isIn(["success", "failure", "blocked", "attempt"])
    .withMessage("invalid outcome"),
  query("from").optional().isISO8601().withMessage("from must be an ISO 8601 date"),
  query("to").optional().isISO8601().withMessage("to must be an ISO 8601 date"),
];
