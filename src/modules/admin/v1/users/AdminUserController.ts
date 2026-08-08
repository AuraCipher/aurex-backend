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

/**
 * POST /users/:id/unlock — manual support unlock for a `forced_password_reset`
 * account (the "email not viable" path). Gated by jwtTokenVerifier + isAdmin
 * (routed in admin/v1/routes.ts). Optional body:
 *   { new_password?: string, revoke_sessions?: boolean }
 * `revoke_sessions` defaults true (the attacker's live sessions must not
 * survive the unlock); a too-short `new_password` is rejected rather than
 * silently ignored.
 */
export const unlockUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawId = typeof req.params.id === "string" ? req.params.id : "";
    const userId = Number.parseInt(rawId, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(
        createHttpError(400, "Invalid user id", { code: "admin_user_not_found" })
      );
    }

    const body = (req.body ?? {}) as { new_password?: unknown; revoke_sessions?: unknown };
    const opts: { new_password?: string; revoke_sessions?: boolean } = {};
    if (typeof body.new_password === "string") {
      if (body.new_password.length < 8) {
        return next(createHttpError(400, "Password must be at least 8 characters"));
      }
      opts.new_password = body.new_password;
    }
    if (typeof body.revoke_sessions === "boolean") {
      opts.revoke_sessions = body.revoke_sessions;
    }

    const unlocked = await AdminUserService.unlockUser(userId, opts);
    if (!unlocked) {
      return next(
        createHttpError(404, "User not found", { code: "admin_user_not_found" })
      );
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};
