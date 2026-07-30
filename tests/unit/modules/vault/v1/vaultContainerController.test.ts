import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("bcryptjs", () => ({
  default: { hash: vi.fn(), compare: vi.fn(), genSalt: vi.fn() },
  hash: vi.fn(),
  compare: vi.fn(),
  genSalt: vi.fn(),
}));

describe("modules/vault/v1/vaultContainerController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {}, query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("listVaults returns 200 with vaults", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Personal", password_count: 5 }] });
    const { listVaults } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await listVaults(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, data: expect.any(Array) })
    );
  });

  it("listVaults calls next on DB error", async () => {
    mockQuery.mockRejectedValueOnce(new Error("DB Error"));
    const { listVaults } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await listVaults(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
  });

  it("createVault returns 201 with vault data", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Personal", color: "#6C63FF", icon: "lock" }] });
    mockReq.body = { name: "Personal" };
    const { createVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await createVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("createVault returns 400 when name missing", async () => {
    mockReq.body = {};
    const { createVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await createVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Vault name is required" })
    );
  });

  it("updateVault returns 200 with updated vault", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Updated" }], rowCount: 1 });
    mockReq.params = { id: "1" };
    mockReq.body = { name: "Updated" };
    const { updateVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await updateVault(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("updateVault returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    mockReq.params = { id: "999" };
    mockReq.body = { name: "Nope" };
    const { updateVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await updateVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it("deleteVault returns 200 on success", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 });
    mockReq.params = { id: "1" };
    const { deleteVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await deleteVault(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, message: "Vault deleted successfully" })
    );
  });

  it("deleteVault returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    mockReq.params = { id: "999" };
    const { deleteVault } = await import("../../../../../src/modules/vault/v1/vaultContainerController");
    await deleteVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });
});
