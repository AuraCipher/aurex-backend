import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/chat/v1/conversationController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  describe("getOrCreateConversation", () => {
    it("returns existing conversation from last 24 hours", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, title: "Old Chat" }] });
      const { getOrCreateConversation } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getOrCreateConversation(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, isNew: false })
      );
    });

    it("creates new conversation when no recent one exists", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 2, title: "New Conversation" }] });
      const { getOrCreateConversation } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getOrCreateConversation(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(201);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, isNew: true })
      );
    });

    it("calls next(error) on DB failure", async () => {
      mockQuery.mockRejectedValueOnce(new Error("DB Error"));
      const { getOrCreateConversation } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getOrCreateConversation(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  describe("createConversation", () => {
    it("creates conversation with provided title", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, title: "My Chat" }] });
      mockReq.body = { title: "My Chat" };
      const { createConversation } = await import("../../../../../src/modules/chat/v1/conversationController");
      await createConversation(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(201);
    });

    it("creates conversation with default title", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, title: "New Conversation" }] });
      mockReq.body = {};
      const { createConversation } = await import("../../../../../src/modules/chat/v1/conversationController");
      await createConversation(mockReq, mockRes, mockNext);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.any(String),
        [1, "New Conversation"]
      );
    });
  });

  describe("getMessages", () => {
    it("returns 400 for invalid conversation ID", async () => {
      mockReq.params = { id: "abc" };
      const { getMessages } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getMessages(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
    });

    it("returns 404 when conversation not found", async () => {
      mockReq.params = { id: "999" };
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { getMessages } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getMessages(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(404);
    });

    it("returns messages for valid conversation", async () => {
      mockReq.params = { id: "5" };
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 5, user_id: 1 }] });
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, role: "user", content: "Hi" }] });
      const { getMessages } = await import("../../../../../src/modules/chat/v1/conversationController");
      await getMessages(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, messages: expect.any(Array) })
      );
    });
  });
});
