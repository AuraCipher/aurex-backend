import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

const mockBulkMove = vi.fn();
const mockBulkCopy = vi.fn();
vi.mock("../../../../../src/modules/vault/v1/vaultCategoriesService", () => ({
  bulkMovePasswordsByCategory: mockBulkMove,
  bulkCopyPasswordsByCategory: mockBulkCopy,
}));

describe("modules/vault/v1/categoriesController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {}, query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("listCategories returns categories", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Login" }] });
    mockReq.params = { vaultId: "1" };
    const { listCategories } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await listCategories(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true })
    );
  });

  it("createCategory returns 201", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "New" }] });
    mockReq.params = { vaultId: "1" };
    mockReq.body = { name: "New" };
    const { createCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await createCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("createCategory returns 400 when name missing", async () => {
    mockReq.params = { vaultId: "1" };
    mockReq.body = {};
    const { createCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await createCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("deleteCategory returns 200", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockReq.params = { vaultId: "1", id: "1" };
    const { deleteCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await deleteCategory(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("updateCategory returns 200", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, name: "Updated" }], rowCount: 1 });
    mockReq.params = { vaultId: "1", id: "1" };
    mockReq.body = { name: "Updated" };
    const { updateCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await updateCategory(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("updateCategory returns 400 when name missing", async () => {
    mockReq.params = { vaultId: "1", id: "1" };
    mockReq.body = {};
    const { updateCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await updateCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("updateCategory returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    mockReq.params = { vaultId: "1", id: "999" };
    mockReq.body = { name: "Nope" };
    const { updateCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await updateCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it("bulkMoveCategory returns 400 when params missing", async () => {
    mockReq.body = {};
    const { bulkMoveCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await bulkMoveCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("bulkMoveCategory returns 200 with moved count", async () => {
    mockBulkMove.mockResolvedValueOnce(5);
    mockReq.body = { vault_id: "1", from_category: "Old", to_category: "New" };
    const { bulkMoveCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await bulkMoveCategory(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { moved: 5 } })
    );
  });

  it("bulkCopyCategory returns 400 when params missing", async () => {
    mockReq.body = {};
    const { bulkCopyCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await bulkCopyCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("bulkCopyCategory returns 201 with copied count", async () => {
    mockBulkCopy.mockResolvedValueOnce(5);
    mockReq.body = { vault_id: "1", from_category: "Old", to_category: "New" };
    const { bulkCopyCategory } = await import("../../../../../src/modules/vault/v1/categoriesController");
    await bulkCopyCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });
});
