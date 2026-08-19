import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { getSecurityActivity } from "../../../shared/activity-log/service";
import { DEFAULT_LIMIT, DEFAULT_OFFSET } from "../../../shared/activity-log/constants";

const getSecurityActivityController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.userId) {
      return next(createHttpError(401, "Unauthorized: User ID missing."));
    }

    const limit = req.query.limit !== undefined ? parseInt(req.query.limit as string, 10) : DEFAULT_LIMIT;
    const offset = req.query.offset !== undefined ? parseInt(req.query.offset as string, 10) : DEFAULT_OFFSET;

    const page = await getSecurityActivity(req.userId, { limit, offset });

    res.status(200).json({
      success: true,
      activity: page.rows,
      pagination: { limit, offset, total: page.total },
    });
  } catch (error) {
    next(error);
  }
};

export { getSecurityActivityController };
