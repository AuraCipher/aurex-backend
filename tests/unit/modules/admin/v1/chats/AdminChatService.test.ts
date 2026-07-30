import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/admin/v1/chats/AdminChatService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAllChatsData returns conversations with limit", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, title: "Chat" }] });
    const service = await import("../../../../../../src/modules/admin/v1/chats/AdminChatService");
    const result = await service.getAllChatsData(10);
    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("SELECT * FROM conversations"),
      [10]
    );
  });

  it("getChatMessages returns messages for conversation", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, content: "Hello" }] });
    const service = await import("../../../../../../src/modules/admin/v1/chats/AdminChatService");
    const result = await service.getChatMessages("1");
    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("SELECT * FROM messages"),
      ["1"]
    );
  });
});
