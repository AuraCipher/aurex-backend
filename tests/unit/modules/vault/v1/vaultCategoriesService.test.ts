import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/vault/v1/vaultCategoriesService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bulkMovePasswordsByCategory returns moved count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 5 });
    const { bulkMovePasswordsByCategory } = await import("../../../../../src/modules/vault/v1/vaultCategoriesService");
    const result = await bulkMovePasswordsByCategory(1, 1, "Old", "New");
    expect(result).toBe(5);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE passwords"),
      ["New", 1, 1, "Old"]
    );
  });

  it("bulkMovePasswordsByCategory uses LOWER for case-insensitive match", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 3 });
    const { bulkMovePasswordsByCategory } = await import("../../../../../src/modules/vault/v1/vaultCategoriesService");
    await bulkMovePasswordsByCategory(1, 1, "old", "New");
    expect(mockQuery.mock.calls[0][0]).toContain("LOWER");
  });

  it("bulkCopyPasswordsByCategory returns copied count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 5 });
    const { bulkCopyPasswordsByCategory } = await import("../../../../../src/modules/vault/v1/vaultCategoriesService");
    const result = await bulkCopyPasswordsByCategory(1, 1, "Old", "New");
    expect(result).toBe(5);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO passwords"),
      ["New", 1, 1, "Old"]
    );
  });

  it("bulkCopyPasswordsByCategory returns 0 when none match", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const { bulkCopyPasswordsByCategory } = await import("../../../../../src/modules/vault/v1/vaultCategoriesService");
    const result = await bulkCopyPasswordsByCategory(1, 1, "Empty", "Dst");
    expect(result).toBe(0);
  });

  it("throws on DB error", async () => {
    mockQuery.mockRejectedValueOnce(new Error("DB Error"));
    const { bulkMovePasswordsByCategory } = await import("../../../../../src/modules/vault/v1/vaultCategoriesService");
    await expect(bulkMovePasswordsByCategory(1, 1, "Old", "New")).rejects.toThrow("DB Error");
  });
});
