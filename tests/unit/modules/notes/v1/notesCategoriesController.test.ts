import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockBulkUpdateCategory = vi.fn();
const mockBulkRemoveCategory = vi.fn();
const mockBulkMoveNotesByCategory = vi.fn();
const mockBulkCopyNotesByCategory = vi.fn();

vi.mock("../../../../../src/modules/notes/v1/notesCategoriesService", () => ({
  bulkUpdateCategory: mockBulkUpdateCategory,
  bulkRemoveCategory: mockBulkRemoveCategory,
  bulkMoveNotesByCategory: mockBulkMoveNotesByCategory,
  bulkCopyNotesByCategory: mockBulkCopyNotesByCategory,
}));

describe("modules/notes/v1/notesCategoriesController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("renameCategory returns 400 when old_name missing", async () => {
    const { renameCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await renameCategory(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("renameCategory returns 200 on success", async () => {
    mockBulkUpdateCategory.mockResolvedValueOnce(5);
    mockReq.body = { old_name: "Old", new_name: "New" };
    const { renameCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await renameCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, data: expect.objectContaining({ count: 5 }) })
    );
  });

  it("deleteCategory returns 400 when name missing", async () => {
    const { deleteCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await deleteCategory(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("deleteCategory returns 200 on success", async () => {
    mockBulkRemoveCategory.mockResolvedValueOnce(3);
    mockReq.body = { name: "Old" };
    const { deleteCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await deleteCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true })
    );
  });

  it("moveNotesByCategory returns 400 when from/to missing", async () => {
    const { moveNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await moveNotesByCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("moveNotesByCategory returns 200 on success", async () => {
    mockBulkMoveNotesByCategory.mockResolvedValueOnce(7);
    mockReq.body = { from_category: "Src", to_category: "Dst" };
    const { moveNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await moveNotesByCategory(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("copyNotesByCategory returns 201 with copied count", async () => {
    mockBulkCopyNotesByCategory.mockResolvedValueOnce(7);
    mockReq.body = { from_category: "Src", to_category: "Dst" };
    const { copyNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await copyNotesByCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("copyNotesByCategory returns 400 when from_category missing", async () => {
    const { copyNotesByCategory } = await import("../../../../../src/modules/notes/v1/notesCategoriesController");
    await copyNotesByCategory(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });
});
