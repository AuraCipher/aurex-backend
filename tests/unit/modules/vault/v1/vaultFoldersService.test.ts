import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/vault/v1/vaultFoldersService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("movePasswordToFolder updates folder and returns entry", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, folder: "New" }] });
    const { movePasswordToFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await movePasswordToFolder(1, 1, "New");
    expect(result).toEqual({ id: 1, folder: "New" });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE passwords SET folder"),
      ["New", 1, 1]
    );
  });

  it("movePasswordToFolder returns null when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { movePasswordToFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await movePasswordToFolder(1, 999, "New");
    expect(result).toBeNull();
  });

  it("movePasswordToVault updates vault_id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, vault_id: 2 }] });
    const { movePasswordToVault } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await movePasswordToVault(1, 1, 2);
    expect(result?.vault_id).toBe(2);
  });

  it("bulkMovePasswordsByFolder returns count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 5 });
    const { bulkMovePasswordsByFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkMovePasswordsByFolder(1, 1, "A", "B");
    expect(result).toBe(5);
  });

  it("bulkMovePasswordsByFolder returns 0 when none match", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const { bulkMovePasswordsByFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkMovePasswordsByFolder(1, 1, "Empty", "B");
    expect(result).toBe(0);
  });

  it("bulkMovePasswordsToVault returns count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 8 });
    const { bulkMovePasswordsToVault } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkMovePasswordsToVault(1, 1, 2);
    expect(result).toBe(8);
  });

  it("bulkCopyPasswordsByFolder returns count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 5 });
    const { bulkCopyPasswordsByFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkCopyPasswordsByFolder(1, 1, "A", "B");
    expect(result).toBe(5);
  });

  it("bulkCopyPasswordsByFolder inserts with SELECT ... INTO pattern", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 3 });
    const { bulkCopyPasswordsByFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkCopyPasswordsByFolder(1, 1, "Src", "Dst");
    expect(result).toBe(3);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO passwords"),
      expect.arrayContaining(["Dst", 1, 1, "Src"])
    );
  });

  it("bulkCopyPasswordsToVault returns count", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 10 });
    const { bulkCopyPasswordsToVault } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await bulkCopyPasswordsToVault(1, 1, 2);
    expect(result).toBe(10);
  });

  it("copyPassword returns new entry with overrides", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 2, copied_from: 1 }] });
    const { copyPassword } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await copyPassword(1, 1, { folder: "NewFolder" });
    expect(result?.id).toBe(2);
  });

  it("copyPassword returns null when source not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { copyPassword } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    const result = await copyPassword(1, 999, {});
    expect(result).toBeNull();
  });

  it("throws error on DB failure", async () => {
    mockQuery.mockRejectedValueOnce(new Error("DB Error"));
    const { movePasswordToFolder } = await import("../../../../../src/modules/vault/v1/vaultFoldersService");
    await expect(movePasswordToFolder(1, 1, "New")).rejects.toThrow("DB Error");
  });
});
