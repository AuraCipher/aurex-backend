import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { config } from "../../config/config";

// ── Validation schema ───────────────────────────────────────

const chatMessageSchema = z.object({
  message: z
    .string({ error: "message is required" })
    .trim()
    .min(1, "Message cannot be empty")
    .max(2000, "Message cannot exceed 2000 characters"),
  conversation_id: z
    .number()
    .int("conversation_id must be an integer")
    .positive("conversation_id must be positive")
    .optional(),
});

// ── Types for the FastAPI response ──────────────────────────

interface AiServiceResponse {
  response: string;
  tool_used: string | null;
}

interface AiHealthResponse {
  status: string;
  model: string | null;
}

// ── Validation middleware ───────────────────────────────────

const validateChatMessage = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const result = chatMessageSchema.safeParse(req.body);

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));

    res.status(400).json({ success: false, errors });
    return;
  }

  // Replace body with parsed+trimmed data
  req.body = result.data;
  next();
};

// ── POST /chat — proxy message to FastAPI ───────────────────

const sendMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId!;
    const { message, conversation_id } = req.body;

    // Forward the message to the FastAPI AI service with a 30-second timeout.
    // AbortController ensures we don't hang forever if inference is slow.
    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), 30_000);

    try {
      const fetchResponse = await fetch(`${config.ai_service_url}/chat/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          user_id: userId,
          conversation_id: conversation_id ?? null,
        }),
        signal: abortController.signal,
      });

      clearTimeout(timeout);

      if (!fetchResponse.ok) {
        // FastAPI returned an error status — don't expose internals to client
        res.status(503).json({
          success: false,
          error: "AI service unavailable. Try again shortly.",
        });
        return;
      }

      const data = (await fetchResponse.json()) as AiServiceResponse;

      res.status(200).json({
        success: true,
        data: {
          response: data.response,
          tool_used: data.tool_used ?? null,
        },
      });
    } catch (fetchError) {
      clearTimeout(timeout);

      // Network error, timeout, or connection refused — FastAPI is down
      // Return 503 gracefully instead of crashing the Express server
      res.status(503).json({
        success: false,
        error: "AI service unavailable. Try again shortly.",
      });
    }
  } catch (error) {
    next(error);
  }
};

// ── GET /chat/health — check if AI service is reachable ─────

const healthCheck = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Ping FastAPI health endpoint with a short timeout (5s).
    // This is a public endpoint — no JWT required — so Flutter can
    // show "AI offline" in the UI before the user even logs in.
    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), 5_000);

    try {
      const fetchResponse = await fetch(`${config.ai_service_url}/health`, {
        signal: abortController.signal,
      });

      clearTimeout(timeout);

      if (fetchResponse.ok) {
        const data = (await fetchResponse.json()) as AiHealthResponse;
        res.status(200).json({
          success: true,
          data: {
            gateway: "ok",
            ai_service: "ok",
            model: data.model ?? null,
          },
        });
      } else {
        // FastAPI is running but returned an error
        res.status(200).json({
          success: true,
          data: {
            gateway: "ok",
            ai_service: "unavailable",
            model: null,
          },
        });
      }
    } catch {
      clearTimeout(timeout);

      // FastAPI is not reachable — still return 200 so the client
      // knows the gateway itself is healthy, just the AI is down
      res.status(200).json({
        success: true,
        data: {
          gateway: "ok",
          ai_service: "unavailable",
          model: null,
        },
      });
    }
  } catch (error) {
    next(error);
  }
};

export { validateChatMessage, sendMessage, healthCheck };
