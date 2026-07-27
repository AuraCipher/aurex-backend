import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  bulkUpdateCategory,
  bulkRemoveCategory,
  bulkMoveNotesByCategory,
  bulkCopyNotesByCategory
} from "./notesCategoriesService";

// ── Bulk Rename Category ─────────────────────────────────────
export const renameCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { old_name, new_name } = req.body;

    if (!old_name || !new_name) {
      return next(createHttpError(400, "old_name and new_name are required"));
    }

    const count = await bulkUpdateCategory(userId, old_name, new_name);

    res.status(200).json({
      success: true,
      data: { count, message: `Updated ${count} notes from '${old_name}' to '${new_name}'` },
    });
  } catch (error) {
    next(error);
  }
};

// ── Bulk Delete Category (sets to Note) ─────────────────────────
export const deleteCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { name } = req.body;

    if (!name) {
      return next(createHttpError(400, "Category name is required"));
    }

    const count = await bulkRemoveCategory(userId, name);

    res.status(200).json({
      success: true,
      data: { count, message: `Removed '${name}' category from ${count} notes. These are now 'Note' category.` },
    });
  } catch (error) {
    next(error);
  }
};

// ── Move all notes from one category to another ────────────────
export const moveNotesByCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_category, to_category } = req.body;
    if (!from_category || !to_category) {
      res.status(400).json({ message: 'from_category and to_category are required' });
      return;
    }
    const count = await bulkMoveNotesByCategory(userId, from_category, to_category);
    res.json({ success: true, data: { moved: count, from_category, to_category } });
  } catch (err) {
    next(err);
  }
};

// ── Copy all notes from one category into another ──────────────
export const copyNotesByCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_category, to_category } = req.body;
    if (!from_category || !to_category) {
      res.status(400).json({ message: 'from_category and to_category are required' });
      return;
    }
    const count = await bulkCopyNotesByCategory(userId, from_category, to_category);
    res.status(201).json({ success: true, data: { copied: count, from_category, to_category } });
  } catch (err) {
    next(err);
  }
};
