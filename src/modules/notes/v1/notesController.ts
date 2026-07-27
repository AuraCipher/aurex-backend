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
  copyNote,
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

// ── Copy Single Note ─────────────────────────────────────────

const copySingleNote = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const noteId = Number(req.params.id);
    const { folder, category } = req.body;

    const noteFromDb = await copyNote(userId, noteId, { folder, category });

    if (!noteFromDb) {
      return next(createHttpError(404, "Note not found"));
    }

    res.status(201).json({
      success: true,
      data: noteFromDb,
    });
  } catch (error) {
    next(error);
  }
};

export { create, getAll, getOne, update, remove, search, pin, copySingleNote };
