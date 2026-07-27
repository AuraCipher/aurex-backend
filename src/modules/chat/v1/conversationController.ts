import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import createHttpError from "http-errors";

// GET /api/v1/chat/conversations/active — get or create active conversation for user
// Returns the most recent open conversation, or creates a new one
const getOrCreateConversation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;

    // SQL: get latest conversation for this user created in last 24h
    const existingQuery = `
      SELECT id, user_id, title, created_at, updated_at
      FROM conversations
      WHERE user_id = $1
        AND created_at > NOW() - INTERVAL '24 hours'
      ORDER BY updated_at DESC
      LIMIT 1
    `;
    const existing = await pool.query(existingQuery, [userId]);

    if (existing.rows.length > 0) {
      res.status(200).json({
        success: true,
        conversation: existing.rows[0],
        isNew: false,
      });
      return;
    }

    // No recent conversation — create a new one
    // SQL: insert new conversation with default title
    const createQuery = `
      INSERT INTO conversations (user_id, title, created_at, updated_at)
      VALUES ($1, $2, NOW(), NOW())
      RETURNING id, user_id, title, created_at, updated_at
    `;
    const created = await pool.query(createQuery, [userId, "New Conversation"]);

    res.status(201).json({
      success: true,
      conversation: created.rows[0],
      isNew: true,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/v1/chat/conversations — force create a new conversation
const createConversation = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const { title } = req.body;

    // SQL: insert new conversation
    const query = `
      INSERT INTO conversations (user_id, title, created_at, updated_at)
      VALUES ($1, $2, NOW(), NOW())
      RETURNING id, user_id, title, created_at, updated_at
    `;
    const result = await pool.query(query, [userId, title || "New Conversation"]);

    res.status(201).json({
      success: true,
      conversation: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/v1/chat/conversations/:id/messages — get messages for a conversation
const getMessages = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.userId;
    const conversationId = parseInt(req.params.id as string);

    if (isNaN(conversationId)) {
      return next(createHttpError(400, "Invalid conversation ID"));
    }

    // SQL: check ownership — IDOR prevention
    const ownerCheck = await pool.query(
      `SELECT id FROM conversations WHERE id = $1 AND user_id = $2`,
      [conversationId, userId]
    );

    if (ownerCheck.rows.length === 0) {
      return next(createHttpError(404, "Conversation not found"));
    }

    // SQL: get messages ordered by creation time, limit to last 50
    const query = `
      SELECT id, conversation_id, role, content, tool_used, created_at
      FROM messages
      WHERE conversation_id = $1
      ORDER BY created_at ASC
      LIMIT 50
    `;
    const result = await pool.query(query, [conversationId]);

    res.status(200).json({
      success: true,
      messages: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

export { getOrCreateConversation, createConversation, getMessages };
