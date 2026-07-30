import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/admin/v1/vaults/AdminVaultService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAllVaultsData returns vaults and passwords", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Vault 1" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Test" }] });
    const service = await import("../../../../../../src/modules/admin/v1/vaults/AdminVaultService");
    const result = await service.getAllVaultsData(10);
    expect(result.vaults).toHaveLength(1);
    expect(result.passwords).toHaveLength(1);
  });

  it("getVaultMetadata returns totals with distribution", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "50" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ folder: "Email", count: "10" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ category: "Login", count: "30" }] });
    const service = await import("../../../../../../src/modules/admin/v1/vaults/AdminVaultService");
    const result = await service.getVaultMetadata();
    expect(result.total).toBe(50);
    expect(result.folders).toHaveLength(1);
    expect(result.categories).toHaveLength(1);
  });
});
