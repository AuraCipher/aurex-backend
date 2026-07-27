import { pool } from "../../../../shared/db/pool";

export const getAllChatsData = async (limit: number = 500) => {
  const query = `
    SELECT * FROM conversations
    ORDER BY created_at DESC
    LIMIT $1
  `;
  const { rows } = await pool.query(query, [limit]);
  return rows;
};

export const getChatMessages = async (conversationId: string) => {
  const query = `
    SELECT * FROM messages
    WHERE conversation_id = $1
    ORDER BY created_at ASC
  `;
  const { rows } = await pool.query(query, [conversationId]);
  return rows;
};
