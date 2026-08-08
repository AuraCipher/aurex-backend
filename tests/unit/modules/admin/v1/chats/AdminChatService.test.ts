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
    // L4: explicit column list, never SELECT *.
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("SELECT id, user_id, title, created_at, updated_at");
    expect(sql).toContain("FROM conversations");
    expect(sql).not.toContain("SELECT *");
    expect(params).toEqual([10]);
  });

  it("getChatMessages returns messages for conversation", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, content: "Hello" }] });
    const service = await import("../../../../../../src/modules/admin/v1/chats/AdminChatService");
    const result = await service.getChatMessages("1");
    expect(result).toHaveLength(1);
    // L4: explicit column list, never SELECT *.
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain(
      "SELECT id, conversation_id, user_id, role, content, tool_used, created_at"
    );
    expect(sql).toContain("FROM messages");
    expect(sql).not.toContain("SELECT *");
    expect(params).toEqual(["1"]);
  });
});
