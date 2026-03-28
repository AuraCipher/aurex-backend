import { Request, Response, NextFunction } from "express";
import * as AdminDashboardService from "./AdminDashboardService";
import createHttpError from "http-errors";

export const getTelemetry = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await AdminDashboardService.getSystemTelemetry();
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
    const stats = await AdminDashboardService.getAdminStats();
    res.json({
      status: "success",
      data: stats,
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

    const data = await AdminDashboardService.getUsers(page, limit, search);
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
    const data = await AdminDashboardService.getUserDetail(userId);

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

export const getRegistrationAnalytics = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const days = parseInt(req.query.days as string) || 30;
    const data = await AdminDashboardService.getRegistrationTrends(days);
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
    const data = await AdminDashboardService.getVoiceVerificationStats();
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
    const data = await AdminDashboardService.getNotesMetadata();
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
    const data = await AdminDashboardService.getVaultMetadata();
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllUsersDataHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminDashboardService.getAllUsersData(limit);
    
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllChatsDataHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminDashboardService.getAllChatsData(limit);
    
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getChatMessagesHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conversationId = req.params.id as string;
    const data = await AdminDashboardService.getChatMessages(conversationId);
    
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllVaultsDataHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminDashboardService.getAllVaultsData(limit);
    
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllNotesDataHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminDashboardService.getAllNotesData(limit);
    
    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
