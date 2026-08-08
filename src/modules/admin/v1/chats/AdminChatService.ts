import { pool } from "../../../../shared/db/pool";

export const getAllChatsData = async (limit: number = 500) => {
  // L4 hardening: explicit column list (no credentials in these tables, but
  // SELECT * is banned for admin exports regardless).
  const query = `
    SELECT id, user_id, title, created_at, updated_at
    FROM conversations
    ORDER BY created_at DESC
    LIMIT $1
  `;
  const { rows } = await pool.query(query, [limit]);
  return rows;
};

export const getChatMessages = async (conversationId: string) => {
  const query = `
    SELECT id, conversation_id, user_id, role, content, tool_used, created_at
    FROM messages
    WHERE conversation_id = $1
    ORDER BY created_at ASC
  `;
  const { rows } = await pool.query(query, [conversationId]);
  return rows;
};
