import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/notes/v1/notesCategoriesService", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("bulkUpdateCategory updates notes from old_category to new_category", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 4 });
    const { bulkUpdateCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesService");
    const result = await bulkUpdateCategory(1, "Old", "New");
    expect(result).toBe(4);
  });

  it("bulkRemoveCategory sets category to NULL", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 2 });
    const { bulkRemoveCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesService");
    const result = await bulkRemoveCategory(1, "DeleteMe");
    expect(result).toBe(2);
  });

  it("bulkMoveNotesByCategory renames category", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 6 });
    const { bulkMoveNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesService");
    const result = await bulkMoveNotesByCategory(1, "Src", "Dst");
    expect(result).toBe(6);
  });

  it("bulkCopyNotesByCategory copies notes to target category", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const { bulkCopyNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesService");
    const result = await bulkCopyNotesByCategory(1, "Src", "Dst");
    expect(result).toBe(1);
  });

  it("throws error when database query fails", async () => {
    mockQuery.mockRejectedValueOnce(new Error("DB Error"));
    const { bulkUpdateCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesService");
    await expect(bulkUpdateCategory(1, "Old", "New")).rejects.toThrow("DB Error");
  });
});
