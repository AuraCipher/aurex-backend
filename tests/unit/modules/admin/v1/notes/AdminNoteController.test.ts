import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetAllNotesData = vi.fn();
const mockGetNotesMetadata = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/notes/AdminNoteService", () => ({
  getAllNotesData: mockGetAllNotesData,
  getNotesMetadata: mockGetNotesMetadata,
}));

describe("modules/admin/v1/notes/AdminNoteController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("getAllNotesData returns data", async () => {
    mockGetAllNotesData.mockResolvedValueOnce([{ id: 1, title: "Note" }]);
    const controller = await import("../../../../../../src/modules/admin/v1/notes/AdminNoteController");
    await controller.getAllNotesData(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getNotesAnalytics returns metadata", async () => {
    mockGetNotesMetadata.mockResolvedValueOnce({ total: 100, pinned: 5, folders: [] });
    const controller = await import("../../../../../../src/modules/admin/v1/notes/AdminNoteController");
    await controller.getNotesAnalytics(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });
});
