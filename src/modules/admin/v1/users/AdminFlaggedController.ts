import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import * as AdminFlaggedService from "./AdminFlaggedService";

export const getFlaggedUsers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const search = (req.query.search as string) || "";
    const data = await AdminFlaggedService.getFlaggedUsers(page, limit, search);
    res.json({ status: "success", data });
  } catch (error) {
    next(error);
  }
};

export const approveRegistration = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const rawId = typeof req.params.id === "string" ? req.params.id : "";
    const userId = Number.parseInt(rawId, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return void next(
        createHttpError(400, "Invalid user id", { code: "admin_user_not_found" })
      );
    }
    const body = (req.body ?? {}) as { approved?: unknown };
    const approved = body.approved !== false; // defaults to true
    const ok = await AdminFlaggedService.approveRegistration(userId, approved);
    if (!ok) {
      return void next(
        createHttpError(404, "User not found", { code: "admin_user_not_found" })
      );
    }
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};
