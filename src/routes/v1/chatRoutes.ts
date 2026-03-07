import { Router } from "express";
import { jwtTokenVerifier } from "../../middlewares/auth/signIn/jwtTokenVerifierMiddleware";
import { chatLimiter } from "../../middlewares/auth/rateLimitMiddleware";
import {
  validateChatMessage,
  sendMessage,
  healthCheck,
} from "../../controllers/chat/chatController";

const chatRouter = Router();

// GET /api/v1/chat/health — public, no JWT needed
// Flutter can check if the AI service is alive before login
chatRouter.get("/health", healthCheck);

// POST /api/v1/chat — JWT protected + rate limited (60/hour)
// Proxies the message to FastAPI and returns the AI response
chatRouter.post("/", jwtTokenVerifier, chatLimiter, validateChatMessage, sendMessage);

export default chatRouter;
