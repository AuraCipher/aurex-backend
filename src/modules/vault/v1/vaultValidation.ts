import { z } from "zod";
import { Request, Response, NextFunction } from "express";

// ── Schemas ─────────────────────────────────────────────────

const createVaultSchema = z.object({
  site_name: z
    .string({ error: "site_name is required" })
    .min(1, "Site name cannot be empty")
    .max(255, "Site name cannot exceed 255 characters"),
  username: z.string().max(255, "Username cannot exceed 255 characters").optional().nullable(),
  vault_username: z.string().max(255, "Vault username cannot exceed 255 characters").optional(),
  vault_email: z.string().email("Must be a valid email").max(255, "Vault email too long").optional().or(z.literal("")),
  password: z
    .string({ error: "password is required" })
    .min(1, "Password cannot be empty"),
  confirm_password: z.string().optional(),
  site_url: z.string().max(2048, "URL too long").optional().nullable(),
  folder: z.string().max(255).optional(),
  category: z.string().max(255).optional(),
  notes: z.string().max(5000, "Notes cannot exceed 5000 characters").optional(),
  vault_id: z.number().int().positive().optional(),
}).refine((data) => {
  if (data.confirm_password && data.password !== data.confirm_password) {
    return false;
  }
  return true;
}, {
  message: "Passwords do not match",
  path: ["confirm_password"],
});

const updateVaultSchema = z.object({
  site_name: z
    .string()
    .min(1, "Site name cannot be empty")
    .max(255, "Site name cannot exceed 255 characters")
    .optional(),
  username: z.string().max(255, "Username cannot exceed 255 characters").optional().nullable(),
  vault_username: z.string().max(255, "Vault username cannot exceed 255 characters").optional(),
  vault_email: z.string().email("Must be a valid email").max(255, "Vault email too long").optional().or(z.literal("")),
  password: z.string().min(1, "Password cannot be empty").optional(),
  confirm_password: z.string().optional(),
  site_url: z.string().max(2048, "URL too long").optional().nullable(),
  folder: z.string().max(255).optional(),
  category: z.string().max(255).optional(),
  notes: z.string().max(5000, "Notes cannot exceed 5000 characters").optional(),
  vault_id: z.number().int().positive().optional(),
});

const searchVaultSchema = z.object({
  q: z
    .string({ error: "Search query 'q' is required" })
    .min(1, "Search query cannot be empty")
    .max(200, "Search query too long"),
  vault_id: z.string().regex(/^\d+$/).transform(Number).optional(),
});

const getAllVaultSchema = z.object({
  vault_id: z.string().regex(/^\d+$/).transform(Number).optional(),
});

const vaultIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "Entry ID must be a positive integer"),
});

// ── Middleware factory ──────────────────────────────────────
// Same validate pattern used in notes — parses against a Zod schema,
// returns 400 with structured errors on failure.

type Source = "body" | "query" | "params";

const validate =
  (schema: z.ZodTypeAny, source: Source = "body") =>
  (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));

      res.status(400).json({ success: false, errors });
      return;
    }

    // Replace the source object with parsed data so downstream
    // handlers always work with validated, coerced values
    if (source === "body") {
      req.body = result.data;
    } else if (source === "query") {
      Object.assign(req.query, result.data);
    } else if (source === "params") {
      Object.assign(req.params, result.data);
    }

    next();
  };

// ── Exported validation middlewares ─────────────────────────

const validateCreateVault = validate(createVaultSchema, "body");
const validateUpdateVault = validate(updateVaultSchema, "body");
const validateSearchVault = validate(searchVaultSchema, "query");
const validateGetAllVault = validate(getAllVaultSchema, "query");
const validateVaultIdParam = validate(vaultIdParamSchema, "params");

export {
  validateCreateVault,
  validateUpdateVault,
  validateSearchVault,
  validateGetAllVault,
  validateVaultIdParam,
};
