import { Request, Response, NextFunction } from "express";
import * as AdminChatService from "./AdminChatService";

export const getAllChatsData = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string) : 500;
    const data = await AdminChatService.getAllChatsData(limit);

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getChatMessages = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const conversationId = req.params.id as string;
    const data = await AdminChatService.getChatMessages(conversationId);

    res.json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};
