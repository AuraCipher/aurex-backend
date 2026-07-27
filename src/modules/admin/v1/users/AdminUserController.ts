import { Request, Response, NextFunction } from "express";
import * as AdminUserService from "./AdminUserService";
import createHttpError from "http-errors";

export const getAllUsersData = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminUserService.getAllUsersData(limit);

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getUsers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const search = (req.query.search as string) || "";

    const data = await AdminUserService.getUsers(page, limit, search);
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getUserDetail = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.params.id as string;
    const data = await AdminUserService.getUserDetail(userId);

    if (!data) {
      throw createHttpError(404, "User not found");
    }

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
