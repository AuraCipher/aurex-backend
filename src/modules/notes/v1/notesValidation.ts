import { z } from "zod";
import { Request, Response, NextFunction } from "express";

// ── Schemas ─────────────────────────────────────────────────

const createNoteSchema = z.object({
  title: z
    .string({ error: "Title is required" })
    .min(1, "Title cannot be empty")
    .max(255, "Title cannot exceed 255 characters"),
  content: z.string().optional(),
  tags: z.array(z.string().max(50, "Each tag max 50 chars")).max(20, "Max 20 tags").optional(),
  folder: z.string().max(100).optional(),
  category: z.string().max(100).optional(),
});

const updateNoteSchema = z.object({
  title: z
    .string()
    .min(1, "Title cannot be empty")
    .max(255, "Title cannot exceed 255 characters")
    .optional(),
  content: z.string().optional(),
  tags: z.array(z.string().max(50, "Each tag max 50 chars")).max(20, "Max 20 tags").optional(),
  is_pinned: z.boolean().optional(),
  folder: z.string().max(100).optional(),
  category: z.string().max(100).optional(),
});

const pinNoteSchema = z.object({
  is_pinned: z.boolean({ error: "is_pinned is required" }),
});

const searchQuerySchema = z.object({
  q: z
    .string({ error: "Search query 'q' is required" })
    .min(1, "Search query cannot be empty")
    .max(200, "Search query too long"),
});

const noteIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "Note ID must be a positive integer"),
});

// ── Middleware factory ──────────────────────────────────────
// Validates req.body, req.query, or req.params against a Zod schema.
// On failure returns 400 with structured errors — same shape the auth
// validators use so the frontend only needs one error-handling path.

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

    // Replace the source object with the parsed (and coerced) data
    // so downstream handlers always work with validated values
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

const validateCreateNote = validate(createNoteSchema, "body");
const validateUpdateNote = validate(updateNoteSchema, "body");
const validatePinNote = validate(pinNoteSchema, "body");
const validateSearchQuery = validate(searchQuerySchema, "query");
const validateNoteIdParam = validate(noteIdParamSchema, "params");

export {
  validateCreateNote,
  validateUpdateNote,
  validatePinNote,
  validateSearchQuery,
  validateNoteIdParam,
};
