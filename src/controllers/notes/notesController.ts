import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import {
  createNote,
  getAllNotes,
  getNoteById,
  updateNote,
  softDeleteNote,
  searchNotes,
  togglePinNote,
  bulkUpdateFolder,
  bulkUpdateCategory,
  bulkRemoveFolder,
  bulkRemoveCategory,
} from "./notesService";

// ── Create Note ─────────────────────────────────────────────

const create = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { title, content, tags, folder, category } = req.body;

    const noteFromDb = await createNote(userId, { title, content, tags, folder, category });

    res.status(201).json({
      success: true,
      data: noteFromDb,
    });
  } catch (error) {
    next(error);
  }
};

// ── Get All Notes ───────────────────────────────────────────

const getAll = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;

    const notesFromDb = await getAllNotes(userId);

    res.status(200).json({
      success: true,
      data: notesFromDb,
    });
  } catch (error) {
    next(error);
  }
};

// ── Get Single Note ─────────────────────────────────────────

const getOne = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = Number(req.params.id);

    const noteFromDb = await getNoteById(noteId, userId);

    if (!noteFromDb) {
      return next(createHttpError(404, "Note not found"));
    }

    res.status(200).json({
      success: true,
      data: noteFromDb,
    });
  } catch (error) {
    next(error);
  }
};

// ── Update Note ─────────────────────────────────────────────

const update = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = Number(req.params.id);
    const { title, content, tags, is_pinned, folder, category } = req.body;

    const updatedNote = await updateNote(noteId, userId, {
      title,
      content,
      tags,
      is_pinned,
      folder,
      category,
    });

    if (!updatedNote) {
      return next(createHttpError(404, "Note not found"));
    }

    res.status(200).json({
      success: true,
      data: updatedNote,
    });
  } catch (error) {
    next(error);
  }
};

// ── Soft Delete ─────────────────────────────────────────────

const remove = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = Number(req.params.id);

    const deletedNote = await softDeleteNote(noteId, userId);

    if (!deletedNote) {
      return next(createHttpError(404, "Note not found"));
    }

    res.status(200).json({
      success: true,
      data: { message: "Note deleted" },
    });
  } catch (error) {
    next(error);
  }
};

// ── Search Notes ────────────────────────────────────────────

const search = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const keyword = req.query.q as string;

    const notesFromDb = await searchNotes(userId, keyword);

    res.status(200).json({
      success: true,
      data: notesFromDb,
    });
  } catch (error) {
    next(error);
  }
};

// ── Pin / Unpin ─────────────────────────────────────────────

const pin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = Number(req.params.id);
    const { is_pinned } = req.body;

    const pinnedNote = await togglePinNote(noteId, userId, is_pinned);

    if (!pinnedNote) {
      return next(createHttpError(404, "Note not found"));
    }

    res.status(200).json({
      success: true,
      data: pinnedNote,
    });
  } catch (error) {
    next(error);
  }
};

// ── Bulk Rename Folder ───────────────────────────────────────

const bulkRenameFolder = async (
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

// ── Bulk Rename Category ─────────────────────────────────────

const bulkRenameCategory = async (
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

// ── Bulk Delete Folder ───────────────────────────────────────

const bulkDeleteFolder = async (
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

// ── Bulk Delete Category ─────────────────────────────────────

const bulkDeleteCategory = async (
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

export { create, getAll, getOne, update, remove, search, pin, bulkRenameFolder, bulkRenameCategory, bulkDeleteFolder, bulkDeleteCategory };

// PATCH /api/v1/notes/move/folder
export const moveNotesByFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_folder, to_folder } = req.body;
    if (!from_folder || !to_folder) { res.status(400).json({ message: 'from_folder and to_folder are required' }); return; }
    const count = await bulkMoveNotesByFolder(userId, from_folder, to_folder);
    res.json({ success: true, data: { moved: count, from_folder, to_folder } });
  } catch (err) { next(err); }
};

// PATCH /api/v1/notes/move/category
export const moveNotesByCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_category, to_category } = req.body;
    if (!from_category || !to_category) { res.status(400).json({ message: 'from_category and to_category are required' }); return; }
    const count = await bulkMoveNotesByCategory(userId, from_category, to_category);
    res.json({ success: true, data: { moved: count, from_category, to_category } });
  } catch (err) { next(err); }
};

// POST /api/v1/notes/:id/copy
export const copySingleNote = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = parseInt(req.params.id);
    const { folder, category, title } = req.body;
    const newNote = await copyNote(userId, noteId, { folder, category, title });
    if (!newNote) { res.status(404).json({ message: 'Note not found' }); return; }
    res.status(201).json({ success: true, data: newNote });
  } catch (err) { next(err); }
};

// POST /api/v1/notes/copy/folder
export const copyNotesByFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_folder, to_folder } = req.body;
    if (!from_folder || !to_folder) { res.status(400).json({ message: 'from_folder and to_folder are required' }); return; }
    const count = await bulkCopyNotesByFolder(userId, from_folder, to_folder);
    res.status(201).json({ success: true, data: { copied: count, from_folder, to_folder } });
  } catch (err) { next(err); }
};

// POST /api/v1/notes/copy/category
export const copyNotesByCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId!;
    const { from_category, to_category } = req.body;
    if (!from_category || !to_category) { res.status(400).json({ message: 'from_category and to_category are required' }); return; }
    const count = await bulkCopyNotesByCategory(userId, from_category, to_category);
    res.status(201).json({ success: true, data: { copied: count, from_category, to_category } });
  } catch (err) { next(err); }
};
