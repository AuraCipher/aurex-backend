import { Request, Response, NextFunction } from "express";
import * as AdminTelemetryService from "./AdminTelemetryService";

export const getTelemetry = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminTelemetryService.getSystemTelemetry();
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getStats = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await AdminTelemetryService.getAdminStats();
    res.json({
      status: "success",
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

export const getRegistrationAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const days = parseInt(req.query.days as string) || 30;
    const data = await AdminTelemetryService.getRegistrationTrends(days);
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getVoiceVerificationAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminTelemetryService.getVoiceVerificationStats();
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
