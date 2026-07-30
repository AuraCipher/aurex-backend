import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    port: "9000",
    nodeEnv: "test",
    jwt_secret: "test-secret",
    vault_encryption_key: "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    ai_service_url: "http://localhost:18000",
    service_auth_secret: "test-svc-secret",
    database_url: "postgresql://test:test@localhost:15432/aurex_test",
    service_auth_token_expiry_sec: 60,
    internal_api_key: "test-internal-api-key",
    cors_origin: "http://localhost:3000",
    audit_log_dir: "./logs/test-audit",
    cert_dir: "./certs",
    nonce_cleanup_interval: 300000,
    service_auth_private_key_path: "./certs/service-auth-private.pem",
    service_auth_public_key_path: "./certs/service-auth-public.pem",
  },
}));

const mockIssueCapabilityToken = vi.fn();
vi.mock("../../../../../src/modules/service-auth/v1/serviceAuthService", () => ({
  issueCapabilityToken: mockIssueCapabilityToken,
}));

function mockFetchSuccess(data: Record<string, unknown>) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(data),
  });
}

function mockFetchError(status: number, text: string) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    text: () => Promise.resolve(text),
  });
}

describe("modules/chat/v1/chatController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({
      userId: 1,
      body: {},
      headers: { authorization: "Bearer test-token" },
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  describe("sendMessage", () => {
    it("returns 400 when message is empty", async () => {
      mockReq.body = { message: "" };
      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain("empty");
    });

    it("returns 400 when message exceeds 4000 characters", async () => {
      mockReq.body = { message: "x".repeat(4001) };
      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain("too long");
    });

    it("returns 404 when conversation_id does not belong to user", async () => {
      mockReq.body = { message: "Hi", conversation_id: 999 };
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(404);
    });

    it("creates new conversation when no conversation_id provided", async () => {
      globalThis.fetch = mockFetchSuccess({
        response: "Hello!",
        model: "llama-3.3-70b",
        provider: "groq",
        tool_used: null,
      }) as any;
      mockIssueCapabilityToken.mockReturnValue({ token: "mock-session-token" });

      mockReq.body = { message: "Hello!" };
      // create conversation
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      // insert user message
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      // fetch history
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // fetch memory
      mockQuery.mockResolvedValueOnce({ rows: [] });
      // insert assistant response
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      // update conversation
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO conversations"),
        expect.arrayContaining([1, expect.any(String)])
      );
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, response: "Hello!" })
      );
    });

    it("sends message with existing conversation", async () => {
      globalThis.fetch = mockFetchSuccess({
        response: "Sure!",
        model: "llama-3.3-70b",
        provider: "groq",
        tool_used: null,
      }) as any;
      mockIssueCapabilityToken.mockReturnValue({ token: "mock-session-token" });

      mockReq.body = { message: "Help me", conversation_id: 5 };
      // ownership check
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }] });
      // insert user message
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      // fetch history
      mockQuery.mockResolvedValueOnce({ rows: [{ role: "user", content: "Hi" }] });
      // fetch memory
      mockQuery.mockResolvedValueOnce({ rows: [{ key: "name", value: "Hasan", confidence: 0.9 }] });
      // insert assistant response
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      // update conversation
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ conversation_id: 5 })
      );
    });

    it("handles AI service error", async () => {
      globalThis.fetch = mockFetchError(500, "AI error") as any;
      mockReq.body = { message: "Hello" };
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }] });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(503);
    });

    it("handles AI service timeout (AbortError)", async () => {
      globalThis.fetch = vi.fn().mockRejectedValue({
        name: "AbortError",
        message: "The operation was aborted",
      });
      mockReq.body = { message: "Hello" };
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }] });
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [] });

      const { sendMessage } = await import("../../../../../src/modules/chat/v1/chatController");
      await sendMessage(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(503);
    });
  });

  describe("healthCheck", () => {
    it("returns ok when AI service is reachable", async () => {
      globalThis.fetch = mockFetchSuccess({ status: "ok", model: "llama-3.3-70b" }) as any;
      const { healthCheck } = await import("../../../../../src/modules/chat/v1/chatController");
      await healthCheck(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ gateway: "ok", ai_service: "ok" }),
        })
      );
    });

    it("returns unavailable when AI service returns non-ok", async () => {
      globalThis.fetch = mockFetchError(503, "Down") as any;
      const { healthCheck } = await import("../../../../../src/modules/chat/v1/chatController");
      await healthCheck(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ ai_service: "unavailable" }),
        })
      );
    });

    it("returns unavailable when AI service fetch throws", async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network error"));
      const { healthCheck } = await import("../../../../../src/modules/chat/v1/chatController");
      await healthCheck(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ ai_service: "unavailable" }),
        })
      );
    });
  });
});
