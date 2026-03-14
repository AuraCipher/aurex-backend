import { Router } from "express";
import { jwtTokenVerifier } from "../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { chatLimiter } from "../../middlewares/auth/rateLimitMiddleware";
import {
  sendMessage,
  healthCheck,
} from "../../controllers/chat/chatController";
import {
  getOrCreateConversation,
  createConversation,
  getMessages,
} from "../../controllers/chat/conversationController";

const chatRouter = Router();

// GET /api/v1/chat/health — public, no JWT needed
// Flutter can check if the AI service is alive before login
chatRouter.get("/health", healthCheck);

// POST /api/v1/chat — JWT protected + rate limited (60/hour)
// Sends message to FastAPI with conversation history + user facts
chatRouter.post("/", jwtTokenVerifier, chatLimiter, sendMessage);

// ── Conversation management ─────────────────────────────────

// GET /api/v1/chat/conversations/active — get or create active conversation
chatRouter.get("/conversations/active", jwtTokenVerifier, getOrCreateConversation);

// POST /api/v1/chat/conversations — force create a new conversation
chatRouter.post("/conversations", jwtTokenVerifier, createConversation);

// GET /api/v1/chat/conversations/:id/messages — get messages for a conversation
chatRouter.get("/conversations/:id/messages", jwtTokenVerifier, getMessages);

export default chatRouter;
