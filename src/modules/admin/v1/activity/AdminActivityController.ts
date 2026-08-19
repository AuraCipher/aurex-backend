import { Request, Response, NextFunction } from "express";
import * as AdminActivityService from "./AdminActivityService";

export const getActivity = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminActivityService.getActivity({
      ...(req.query.limit !== undefined
        ? { limit: parseInt(req.query.limit as string, 10) }
        : {}),
      ...(req.query.offset !== undefined
        ? { offset: parseInt(req.query.offset as string, 10) }
        : {}),
      ...(req.query.userId !== undefined
        ? { userId: parseInt(req.query.userId as string, 10) }
        : {}),
      ...(req.query.eventType !== undefined
        ? { eventType: req.query.eventType as string }
        : {}),
      ...(req.query.category !== undefined
        ? {
            category: req.query.category as AdminActivityService.AdminActivityQuery["category"],
          }
        : {}),
      ...(req.query.outcome !== undefined
        ? {
            outcome: req.query.outcome as AdminActivityService.AdminActivityQuery["outcome"],
          }
        : {}),
      ...(req.query.from !== undefined ? { from: req.query.from as string } : {}),
      ...(req.query.to !== undefined ? { to: req.query.to as string } : {}),
    });
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
