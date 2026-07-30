import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/notes/v1/notesFoldersService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bulkUpdateFolder updates notes from old_name to new_name", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 3 });
    const { bulkUpdateFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkUpdateFolder(1, "Old", "New");
    expect(result).toBe(3);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE notes"),
      expect.arrayContaining(["New", 1, "Old"])
    );
  });

  it("bulkUpdateFolder returns 0 when no rows affected", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const { bulkUpdateFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkUpdateFolder(2, "Nonexistent", "New");
    expect(result).toBe(0);
  });

  it("bulkRemoveFolder sets folder to General", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 5 });
    const { bulkRemoveFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkRemoveFolder(1, "DeleteMe");
    expect(result).toBe(5);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("folder = 'General'"),
      expect.arrayContaining([1, "DeleteMe"])
    );
  });

  it("bulkMoveNotesByFolder moves notes between folders", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 7 });
    const { bulkMoveNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkMoveNotesByFolder(1, "Src", "Dst");
    expect(result).toBe(7);
  });

  it("bulkMoveNotesByFolder returns 0 when no notes to move", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const { bulkMoveNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkMoveNotesByFolder(1, "Empty", "Dst");
    expect(result).toBe(0);
  });

  it("bulkCopyNotesByFolder copies notes to target folder", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }, { id: 2 }], rowCount: 2 });
    const { bulkCopyNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkCopyNotesByFolder(1, "Src", "Dst");
    expect(result).toBe(2);
  });

  it("bulkCopyNotesByFolder returns 0 when no source notes", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const { bulkCopyNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    const result = await bulkCopyNotesByFolder(1, "Empty", "Dst");
    expect(result).toBe(0);
  });

  it("throws error when database query fails", async () => {
    mockQuery.mockRejectedValueOnce(new Error("DB Error"));
    const { bulkUpdateFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersService");
    await expect(bulkUpdateFolder(1, "Old", "New")).rejects.toThrow("DB Error");
  });
});
