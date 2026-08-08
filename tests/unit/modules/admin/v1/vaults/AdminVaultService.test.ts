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

    // L4: explicit column lists — the vaults query NEVER surfaces
    // master_password_hash and the passwords query never surfaces
    // encrypted_password / confirm_password_hash.
    const [vaultSql] = mockQuery.mock.calls[0] as [string];
    const [passwordSql] = mockQuery.mock.calls[1] as [string];
    expect(vaultSql).toContain("SELECT id, user_id, name, description, master_username");
    expect(vaultSql).not.toContain("master_password_hash");
    expect(vaultSql).not.toContain("SELECT *");
    expect(passwordSql).toContain("SELECT id, user_id, vault_id, site_name");
    expect(passwordSql).not.toContain("encrypted_password");
    expect(passwordSql).not.toContain("confirm_password_hash");
    expect(passwordSql).not.toContain("SELECT *");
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
