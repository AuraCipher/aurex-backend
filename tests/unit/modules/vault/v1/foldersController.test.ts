import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

const mockMoveToFolder = vi.fn();
const mockMoveToVault = vi.fn();
const mockBulkMoveFolder = vi.fn();
const mockBulkMoveVault = vi.fn();
const mockBulkCopyFolder = vi.fn();
const mockBulkCopyVault = vi.fn();
const mockCopyPwd = vi.fn();

vi.mock("../../../../../src/modules/vault/v1/vaultFoldersService", () => ({
  movePasswordToFolder: mockMoveToFolder,
  movePasswordToVault: mockMoveToVault,
  bulkMovePasswordsByFolder: mockBulkMoveFolder,
  bulkMovePasswordsToVault: mockBulkMoveVault,
  bulkCopyPasswordsByFolder: mockBulkCopyFolder,
  bulkCopyPasswordsToVault: mockBulkCopyVault,
  copyPassword: mockCopyPwd,
}));

describe("modules/vault/v1/foldersController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("listFolders returns folders", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Work" }] });
    mockReq.params = { vaultId: "1" };
    const { listFolders } = await import("../../../../../src/modules/vault/v1/foldersController");
    await listFolders(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true })
    );
  });

  it("createFolder returns 201", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "New" }] });
    mockReq.params = { vaultId: "1" };
    mockReq.body = { name: "New" };
    const { createFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await createFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("createFolder returns 400 when name missing", async () => {
    mockReq.params = { vaultId: "1" };
    mockReq.body = {};
    const { createFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await createFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("deleteFolder returns 200", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    mockReq.params = { vaultId: "1", id: "1" };
    const { deleteFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await deleteFolder(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("updateFolder returns 200", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Updated" }], rowCount: 1 });
    mockReq.params = { vaultId: "1", id: "1" };
    mockReq.body = { name: "Updated" };
    const { updateFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await updateFolder(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("updateFolder returns 400 when name missing", async () => {
    mockReq.params = { vaultId: "1", id: "1" };
    mockReq.body = {};
    const { updateFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await updateFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("updateFolder returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    mockReq.params = { vaultId: "1", id: "999" };
    mockReq.body = { name: "Nope" };
    const { updateFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await updateFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it("movePasswordFolder returns 400 when to_folder missing", async () => {
    mockReq.params = { id: "1" };
    mockReq.body = {};
    const { movePasswordFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await movePasswordFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("movePasswordFolder returns 200 on success", async () => {
    mockMoveToFolder.mockResolvedValueOnce({ id: 1, folder: "New" });
    mockReq.params = { id: "1" };
    mockReq.body = { to_folder: "New" };
    const { movePasswordFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await movePasswordFolder(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("movePasswordFolder returns 404 when not found", async () => {
    mockMoveToFolder.mockResolvedValueOnce(null);
    mockReq.params = { id: "999" };
    mockReq.body = { to_folder: "New" };
    const { movePasswordFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await movePasswordFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it("movePasswordVault returns 400 when to_vault_id missing", async () => {
    mockReq.params = { id: "1" };
    mockReq.body = {};
    const { movePasswordVault } = await import("../../../../../src/modules/vault/v1/foldersController");
    await movePasswordVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("movePasswordVault returns 200 on success", async () => {
    mockMoveToVault.mockResolvedValueOnce({ id: 1, vault_id: 2 });
    mockReq.params = { id: "1" };
    mockReq.body = { to_vault_id: "2" };
    const { movePasswordVault } = await import("../../../../../src/modules/vault/v1/foldersController");
    await movePasswordVault(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("bulkMoveFolder returns 400 when params missing", async () => {
    mockReq.body = {};
    const { bulkMoveFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkMoveFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("bulkMoveFolder returns 200 with moved count", async () => {
    mockBulkMoveFolder.mockResolvedValueOnce(7);
    mockReq.body = { vault_id: "1", from_folder: "A", to_folder: "B" };
    const { bulkMoveFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkMoveFolder(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { moved: 7 } })
    );
  });

  it("bulkMoveVault returns 400 when params missing", async () => {
    mockReq.body = {};
    const { bulkMoveVault } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkMoveVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("bulkMoveVault returns 200 with moved count", async () => {
    mockBulkMoveVault.mockResolvedValueOnce(10);
    mockReq.body = { from_vault_id: "1", to_vault_id: "2" };
    const { bulkMoveVault } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkMoveVault(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { moved: 10 } })
    );
  });

  it("bulkCopyFolder returns 201 with copied count", async () => {
    mockBulkCopyFolder.mockResolvedValueOnce(7);
    mockReq.body = { vault_id: "1", from_folder: "A", to_folder: "B" };
    const { bulkCopyFolder } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkCopyFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("bulkCopyVault returns 201 with copied count", async () => {
    mockBulkCopyVault.mockResolvedValueOnce(10);
    mockReq.body = { from_vault_id: "1", to_vault_id: "2" };
    const { bulkCopyVault } = await import("../../../../../src/modules/vault/v1/foldersController");
    await bulkCopyVault(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("copyPasswordEntry returns 201", async () => {
    mockCopyPwd.mockResolvedValueOnce({ id: 2, copied_from: 1 });
    mockReq.params = { id: "1" };
    const { copyPasswordEntry } = await import("../../../../../src/modules/vault/v1/foldersController");
    await copyPasswordEntry(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("copyPasswordEntry returns 404 when not found", async () => {
    mockCopyPwd.mockResolvedValueOnce(null);
    mockReq.params = { id: "999" };
    const { copyPasswordEntry } = await import("../../../../../src/modules/vault/v1/foldersController");
    await copyPasswordEntry(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });
});
