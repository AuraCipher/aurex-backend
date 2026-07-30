import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createSampleVaultEntry } from "../../../../fixtures/sample-db-rows";

const mockCreateEntry = vi.fn();
const mockGetAllEntries = vi.fn();
const mockGetEntryById = vi.fn();
const mockUpdateEntry = vi.fn();
const mockDeleteEntry = vi.fn();
const mockSearchEntries = vi.fn();

vi.mock("../../../../../src/modules/vault/v1/vaultService", () => ({
  createEntry: mockCreateEntry,
  getAllEntries: mockGetAllEntries,
  getEntryById: mockGetEntryById,
  updateEntry: mockUpdateEntry,
  deleteEntry: mockDeleteEntry,
  searchEntries: mockSearchEntries,
}));

const mockDecrypt = vi.fn();
vi.mock("../../../../../src/shared/encryption/encryption", () => ({
  decrypt: mockDecrypt,
  encrypt: vi.fn((s: string) => `enc:${s}`),
}));

describe("modules/vault/v1/vaultController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {}, query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("create returns 201 with entry (stripping encrypted_password)", async () => {
    const entry = createSampleVaultEntry();
    mockCreateEntry.mockResolvedValueOnce(entry);
    mockReq.body = { site_name: "Test", password: "secret" };
    const { create } = await import("../../../../../src/modules/vault/v1/vaultController");
    await create(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(mockRes.json).toHaveBeenCalled();
    const callArg = mockRes.json.mock.calls[0][0];
    expect(callArg.success).toBe(true);
    expect(callArg.data).not.toHaveProperty("encrypted_password");
  });

  it("create calls next(error) on service failure", async () => {
    mockCreateEntry.mockRejectedValueOnce(new Error("Service error"));
    mockReq.body = { site_name: "Test", password: "secret" };
    const { create } = await import("../../../../../src/modules/vault/v1/vaultController");
    await create(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith(expect.any(Error));
  });

  it("getAll returns 200 with entries", async () => {
    mockGetAllEntries.mockResolvedValueOnce([createSampleVaultEntry()]);
    const { getAll } = await import("../../../../../src/modules/vault/v1/vaultController");
    await getAll(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("getAll passes vault_id query param", async () => {
    mockGetAllEntries.mockResolvedValueOnce([]);
    mockReq.query = { vault_id: "3" };
    const { getAll } = await import("../../../../../src/modules/vault/v1/vaultController");
    await getAll(mockReq, mockRes, mockNext);
    expect(mockGetAllEntries).toHaveBeenCalledWith(1, 3);
  });

  it("getOne returns 200 with decrypted password", async () => {
    const entry = createSampleVaultEntry({ encrypted_password: "enc:testpass" });
    mockGetEntryById.mockResolvedValueOnce(entry);
    mockDecrypt.mockReturnValueOnce("testpass");
    mockReq.params = { id: "1" };
    const { getOne } = await import("../../../../../src/modules/vault/v1/vaultController");
    await getOne(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockDecrypt).toHaveBeenCalledWith("enc:testpass");
    const callArg = mockRes.json.mock.calls[0][0];
    expect(callArg.data.password).toBe("testpass");
  });

  it("getOne returns 404 when not found", async () => {
    mockGetEntryById.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { getOne } = await import("../../../../../src/modules/vault/v1/vaultController");
    await getOne(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("update returns 200 with updated entry", async () => {
    const entry = createSampleVaultEntry({ site_name: "Updated" });
    mockUpdateEntry.mockResolvedValueOnce(entry);
    mockReq.params = { id: "1" };
    mockReq.body = { site_name: "Updated" };
    const { update } = await import("../../../../../src/modules/vault/v1/vaultController");
    await update(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("update returns 404 when not found", async () => {
    mockUpdateEntry.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { update } = await import("../../../../../src/modules/vault/v1/vaultController");
    await update(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("remove returns 200 with success message", async () => {
    mockDeleteEntry.mockResolvedValueOnce(createSampleVaultEntry());
    mockReq.params = { id: "1" };
    const { remove } = await import("../../../../../src/modules/vault/v1/vaultController");
    await remove(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { message: "Vault entry permanently deleted" } })
    );
  });

  it("remove returns 404 when not found", async () => {
    mockDeleteEntry.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { remove } = await import("../../../../../src/modules/vault/v1/vaultController");
    await remove(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("search returns 200 with results", async () => {
    mockSearchEntries.mockResolvedValueOnce([createSampleVaultEntry()]);
    mockReq.query = { q: "test" };
    const { search } = await import("../../../../../src/modules/vault/v1/vaultController");
    await search(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });
});
