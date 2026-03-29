import { Request, Response, NextFunction } from "express";
import * as AdminNoteService from "./AdminNoteService";

export const getAllNotesData = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminNoteService.getAllNotesData(limit);

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getNotesAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminNoteService.getNotesMetadata();
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
