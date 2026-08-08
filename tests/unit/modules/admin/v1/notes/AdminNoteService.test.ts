import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/admin/v1/notes/AdminNoteService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAllNotesData returns notes with limit", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, title: "Note 1" }] });
    const service = await import("../../../../../../src/modules/admin/v1/notes/AdminNoteService");
    const result = await service.getAllNotesData(10);
    expect(result).toHaveLength(1);
    // L4: explicit column list, never SELECT *.
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("SELECT id, user_id, title, content, tags, is_pinned");
    expect(sql).toContain("FROM notes");
    expect(sql).not.toContain("SELECT *");
    expect(params).toEqual([10]);
  });

  it("getNotesMetadata returns counts and folder distribution", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "100" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "5" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ folder: "Work", count: "20" }] });
    const service = await import("../../../../../../src/modules/admin/v1/notes/AdminNoteService");
    const result = await service.getNotesMetadata();
    expect(result.total).toBe(100);
    expect(result.pinned).toBe(5);
    expect(result.folders).toHaveLength(1);
  });
});
