import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import { config } from "../../../shared/config/config";
import { mtlsFetch } from "../../../shared/mtls/httpClient";
import createHttpError from "http-errors";
import { issueCapabilityToken } from "../../service-auth/v1/serviceAuthService";

// ── Types for the FastAPI response ──────────────────────────

interface AiServiceResponse {
  response: string;
  model: string;
  provider: string;
  tool_used: string | null;
  directive?: any;
}

interface AiHealthResponse {
  status: string;
  model: string;
}

// ── POST /chat — save message, pass history to FastAPI, save response ──

const sendMessage = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { message, conversation_id, audio_url, audio_duration_ms, audio_transcription } = req.body;
    const userId = req.userId;

    if (!message || message.trim().length === 0) {
      return next(createHttpError(400, "Message cannot be empty"));
    }

    if (message.length > 4000) {
      return next(createHttpError(400, "Message too long"));
    }

    // Validate audio_url format if provided (must match our upload pattern)
    if (audio_url && !/^\/api\/v1\/voice\/note\/file\/vn_\d+_\d+\.wav$/.test(audio_url)) {
      return next(createHttpError(400, "Invalid audio URL format"));
    }

    // Validate audio_duration_ms range
    if (audio_duration_ms !== undefined && audio_duration_ms !== null) {
      const dur = Number(audio_duration_ms);
      if (isNaN(dur) || dur < 0 || dur > 300_000) {
        return next(createHttpError(400, "Invalid audio duration"));
      }
    }

    // Validate conversation belongs to user if provided
    let convId = conversation_id;
    if (convId) {
      // SQL: verify ownership — IDOR prevention
      const ownerCheck = await pool.query(
        `SELECT id FROM conversations WHERE id = $1 AND user_id = $2`,
        [convId, userId]
      );
      if (ownerCheck.rows.length === 0) {
        return next(createHttpError(404, "Conversation not found"));
      }
    } else {
      // SQL: create a new conversation if none provided
      const newConv = await pool.query(
        `INSERT INTO conversations (user_id, title, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW())
         RETURNING id`,
        [userId, (message as string).substring(0, 50)]
      );
      convId = newConv.rows[0].id;
    }

    // SQL: save user message to DB (with optional voice note metadata)
    await pool.query(
      `INSERT INTO messages (conversation_id, user_id, role, content, audio_url, audio_duration_ms, audio_transcription, created_at)
       VALUES ($1, $2, 'user', $3, $4, $5, $6, NOW())`,
      [
        convId,
        userId,
        (message as string).trim(),
        audio_url || null,
        audio_duration_ms || null,
        audio_transcription || null,
      ]
    );

    // SQL: fetch last 20 messages for context (the user message we just inserted
    // will be the newest — we grab 21 so we can exclude it and send the prior 20)
    const historyResult = await pool.query(
      `SELECT role, content FROM messages
       WHERE conversation_id = $1
       ORDER BY created_at DESC
       LIMIT 21`,
      [convId]
    );
    // Reverse to chronological order, then drop the last item (our just-inserted message)
    const history = historyResult.rows.reverse().slice(0, -1);

    // SQL: fetch user memory facts to inject into AI context
    const memoryResult = await pool.query(
      `SELECT key, value, confidence
       FROM user_memory
       WHERE user_id = $1
         AND confidence >= 0.7
       ORDER BY confidence DESC
       LIMIT 20`,
      [userId]
    );
    const userFacts = memoryResult.rows;

    // Extract the user's JWT token from the Authorization header so the
    // ai-service can use it to call backend APIs on behalf of the user (tool calls).
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    // Generate a trace ID for this chat request to correlate all audit logs
    const traceId = crypto.randomUUID();

    // Issue a pre-issued capability token for the chat session so Python can
    // make its first tool call. Subsequent token exchanges use the dynamic scope.
    const sessionToken = issueCapabilityToken(userId as number, "service:token-exchange", traceId);

    // Call FastAPI AI service with message + history + user facts + token + trace_id
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    let aiResponse: AiServiceResponse;

    try {
      const response = await mtlsFetch(`${config.ai_service_url}/chat/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: (message as string).trim(),
          conversation_history: history,
          user_facts: userFacts,
          user_id: userId,
          conversation_id: convId,
          token,  // forwarded so tool_executor can call /vault, /notes, etc.
          trace_id: traceId,
          session_token: sessionToken.token,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`AI service error ${response.status}: ${errorText}`);
      }

      aiResponse = (await response.json()) as AiServiceResponse;
    } catch (fetchError: unknown) {
      clearTimeout(timeout);
      if (fetchError instanceof Error && fetchError.name === "AbortError") {
        return next(createHttpError(503, "AI service timeout"));
      }
      return next(createHttpError(503, "AI service unavailable"));
    }

    // SQL: save assistant response to DB
    await pool.query(
      `INSERT INTO messages (conversation_id, user_id, role, content, tool_used, created_at)
       VALUES ($1, $2, 'assistant', $3, $4, NOW())`,
      [convId, userId, aiResponse.response, aiResponse.tool_used || null]
    );

    // SQL: update conversation updated_at timestamp
    await pool.query(
      `UPDATE conversations SET updated_at = NOW() WHERE id = $1`,
      [convId]
    );

    res.status(200).json({
      success: true,
      response: aiResponse.response,
      tool_used: aiResponse.tool_used || null,
      directive: aiResponse.directive || null,
      conversation_id: convId,
      model: aiResponse.model,
    });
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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);

    try {
      const fetchResponse = await mtlsFetch(`${config.ai_service_url}/health`, {
        signal: controller.signal,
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

export { sendMessage, healthCheck };
