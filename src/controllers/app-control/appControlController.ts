import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import createHttpError from "http-errors";
import {
  getControlMethod,
  getSupportedApps,
  getRegistryDetails,
} from "../../app-control/registry";
import { AppControlBase } from "../../app-control/AppControlBase";
import { PlatformMethod } from "../../app-control/methods/PlatformMethod";
import { ApiMethod } from "../../app-control/methods/ApiMethod";
import { SeleniumMethod } from "../../app-control/methods/SeleniumMethod";

// ── Validation schema ───────────────────────────────────────

const executeSchema = z.object({
  app: z
    .string({ error: "app is required" })
    .trim()
    .min(1, "App name cannot be empty"),
  action: z
    .string({ error: "action is required" })
    .trim()
    .min(1, "Action cannot be empty"),
  params: z.record(z.string(), z.unknown()).optional(),
});

// ── Validation middleware ───────────────────────────────────

const validateExecute = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const result = executeSchema.safeParse(req.body);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));

    res.status(400).json({ success: false, errors });
    return;
  }

  req.body = result.data;
  next();
};

// ── Method factory ──────────────────────────────────────────
// Returns the correct method class based on the control method type.
// Centralized here so the controller stays clean.

const getMethodInstance = (method: string): AppControlBase => {
  switch (method) {
    case "platform":
      return new PlatformMethod();
    case "api":
      return new ApiMethod();
    case "selenium":
      return new SeleniumMethod();
    default:
      throw new Error(`Unknown control method: ${method}`);
  }
};

// ── POST /execute — run an action on an app ─────────────────

const execute = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { app, action, params } = req.body;
    const appNameLower = (app as string).toLowerCase();

    // Look up the app in the registry to find its control method
    const controlMethod = getControlMethod(appNameLower);

    if (!controlMethod) {
      const supportedList = getSupportedApps().join(", ");
      return next(
        createHttpError(
          400,
          `Unsupported app: ${appNameLower}. Supported apps: [${supportedList}]`
        )
      );
    }

    // Get the right method class and execute the action
    const methodInstance = getMethodInstance(controlMethod);

    // Inject app name into params if missing (PlatformMethod needs it)
    const executionParams = {
      ...(params as Record<string, unknown> ?? {}),
      app: appNameLower
    };

    const result = await methodInstance.execute(
      action as string,
      executionParams
    );

    res.status(200).json({
      success: true,
      data: {
        app: appNameLower,
        action,
        method: controlMethod,
        result,
      },
    });
  } catch (error) {
    next(error);
  }
};

// ── GET /supported-apps — list all apps Aurex can control ────

const supportedApps = (
  _req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    const details = getRegistryDetails();

    res.status(200).json({
      success: true,
      data: {
        apps: details,
        total: Object.keys(details).length,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { validateExecute, execute, supportedApps };
