import { Request, Response, NextFunction } from "express";
import * as AdminVaultService from "./AdminVaultService";

export const getAllVaultsData = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminVaultService.getAllVaultsData(limit);

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getVaultAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminVaultService.getVaultMetadata();
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
