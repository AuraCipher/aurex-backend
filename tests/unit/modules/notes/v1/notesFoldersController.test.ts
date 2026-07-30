import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockBulkUpdateFolder = vi.fn();
const mockBulkRemoveFolder = vi.fn();
const mockBulkMoveNotesByFolder = vi.fn();
const mockBulkCopyNotesByFolder = vi.fn();

vi.mock("../../../../../src/modules/notes/v1/notesFoldersService", () => ({
  bulkUpdateFolder: mockBulkUpdateFolder,
  bulkRemoveFolder: mockBulkRemoveFolder,
  bulkMoveNotesByFolder: mockBulkMoveNotesByFolder,
  bulkCopyNotesByFolder: mockBulkCopyNotesByFolder,
}));

describe("modules/notes/v1/notesFoldersController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("renameFolder returns 400 when old_name missing", async () => {
    const { renameFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await renameFolder(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("renameFolder returns 200 with count on success", async () => {
    mockBulkUpdateFolder.mockResolvedValueOnce(5);
    mockReq.body = { old_name: "Old", new_name: "New" };
    const { renameFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await renameFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("deleteFolder returns 400 when name missing", async () => {
    const { deleteFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await deleteFolder(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("deleteFolder returns 200 with count on success", async () => {
    mockBulkRemoveFolder.mockResolvedValueOnce(3);
    mockReq.body = { name: "Old" };
    const { deleteFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await deleteFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("moveNotesByFolder returns 400 when from/to missing", async () => {
    const { moveNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await moveNotesByFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("moveNotesByFolder returns 200 with moved count", async () => {
    mockBulkMoveNotesByFolder.mockResolvedValueOnce(7);
    mockReq.body = { from_folder: "Src", to_folder: "Dst" };
    const { moveNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await moveNotesByFolder(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalled();
  });

  it("copyNotesByFolder returns 201 with copied count", async () => {
    mockBulkCopyNotesByFolder.mockResolvedValueOnce(7);
    mockReq.body = { from_folder: "Src", to_folder: "Dst" };
    const { copyNotesByFolder } = await import("../../../../../src/modules/notes/v1/notesFoldersController");
    await copyNotesByFolder(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });
});
