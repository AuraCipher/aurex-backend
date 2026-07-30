import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetAllChatsData = vi.fn();
const mockGetChatMessages = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/chats/AdminChatService", () => ({
  getAllChatsData: mockGetAllChatsData,
  getChatMessages: mockGetChatMessages,
}));

describe("modules/admin/v1/chats/AdminChatController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("getAllChatsData returns data", async () => {
    mockGetAllChatsData.mockResolvedValueOnce([{ id: 1, title: "Chat" }]);
    const controller = await import("../../../../../../src/modules/admin/v1/chats/AdminChatController");
    await controller.getAllChatsData(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getChatMessages returns messages", async () => {
    mockGetChatMessages.mockResolvedValueOnce([{ id: 1, content: "Hi" }]);
    mockReq.params = { id: "5" };
    const controller = await import("../../../../../../src/modules/admin/v1/chats/AdminChatController");
    await controller.getChatMessages(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });
});
