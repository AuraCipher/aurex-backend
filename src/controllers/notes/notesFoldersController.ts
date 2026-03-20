import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  bulkUpdateFolder,
  bulkRemoveFolder,
  bulkMoveNotesByFolder,
  bulkCopyNotesByFolder
} from "./notesFoldersService";

// ── Bulk Rename Folder ───────────────────────────────────────
export const renameFolder = async (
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

    const count = await bulkUpdateFolder(userId, old_name, new_name);

    res.status(200).json({
      success: true,
      data: { count, message: `Updated ${count} notes from '${old_name}' to '${new_name}'` },
    });
  } catch (error) {
    next(error);
  }
};

// ── Bulk Delete Folder (sets to General) ───────────────────────
export const deleteFolder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { name } = req.body;

    if (!name) {
      return next(createHttpError(400, "Folder name is required"));
    }

    const count = await bulkRemoveFolder(userId, name);

    res.status(200).json({
      success: true,
      data: { count, message: `Removed '${name}' folder from ${count} notes. These are now in 'General'.` },
    });
  } catch (error) {
    next(error);
  }
};

// ── Move all notes from one folder to another ──────────────────
export const moveNotesByFolder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_folder, to_folder } = req.body;
    if (!from_folder || !to_folder) {
      res.status(400).json({ message: 'from_folder and to_folder are required' });
      return;
    }
    const count = await bulkMoveNotesByFolder(userId, from_folder, to_folder);
    res.json({ success: true, data: { moved: count, from_folder, to_folder } });
  } catch (err) {
    next(err);
  }
};

// ── Copy all notes from one folder into another ────────────────
export const copyNotesByFolder = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_folder, to_folder } = req.body;
    if (!from_folder || !to_folder) {
      res.status(400).json({ message: 'from_folder and to_folder are required' });
      return;
    }
    const count = await bulkCopyNotesByFolder(userId, from_folder, to_folder);
    res.status(201).json({ success: true, data: { copied: count, from_folder, to_folder } });
  } catch (err) {
    next(err);
  }
};
