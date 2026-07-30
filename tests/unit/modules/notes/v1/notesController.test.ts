import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createSampleNote } from "../../../../fixtures/sample-db-rows";

const mockCreateNote = vi.fn();
const mockGetAllNotes = vi.fn();
const mockGetNoteById = vi.fn();
const mockUpdateNote = vi.fn();
const mockSoftDeleteNote = vi.fn();
const mockSearchNotes = vi.fn();
const mockTogglePinNote = vi.fn();
const mockCopyNote = vi.fn();

vi.mock("../../../../../src/modules/notes/v1/notesService", () => ({
  createNote: mockCreateNote,
  getAllNotes: mockGetAllNotes,
  getNoteById: mockGetNoteById,
  updateNote: mockUpdateNote,
  softDeleteNote: mockSoftDeleteNote,
  searchNotes: mockSearchNotes,
  togglePinNote: mockTogglePinNote,
  copyNote: mockCopyNote,
}));

describe("modules/notes/v1/notesController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {}, params: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("create returns 201 with note data", async () => {
    const note = createSampleNote();
    mockCreateNote.mockResolvedValueOnce(note);
    const { create } = await import("../../../../../src/modules/notes/v1/notesController");
    await create(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(mockRes.json).toHaveBeenCalledWith({ success: true, data: note });
  });

  it("create calls next(error) on service failure", async () => {
    const err = new Error("Service error");
    mockCreateNote.mockRejectedValueOnce(err);
    const { create } = await import("../../../../../src/modules/notes/v1/notesController");
    await create(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith(err);
  });

  it("getAll returns 200 with notes array", async () => {
    mockGetAllNotes.mockResolvedValueOnce([createSampleNote()]);
    const { getAll } = await import("../../../../../src/modules/notes/v1/notesController");
    await getAll(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("getOne returns 200 with note", async () => {
    mockGetNoteById.mockResolvedValueOnce(createSampleNote());
    mockReq.params = { id: "1" };
    const { getOne } = await import("../../../../../src/modules/notes/v1/notesController");
    await getOne(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("getOne returns 404 when note not found", async () => {
    mockGetNoteById.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { getOne } = await import("../../../../../src/modules/notes/v1/notesController");
    await getOne(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("update returns 200 with updated note", async () => {
    mockUpdateNote.mockResolvedValueOnce(createSampleNote({ title: "Updated" }));
    mockReq.params = { id: "1" };
    const { update } = await import("../../../../../src/modules/notes/v1/notesController");
    await update(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("update returns 404 when note not found", async () => {
    mockUpdateNote.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { update } = await import("../../../../../src/modules/notes/v1/notesController");
    await update(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("remove soft-deletes and returns 200", async () => {
    mockSoftDeleteNote.mockResolvedValueOnce(createSampleNote());
    mockReq.params = { id: "1" };
    const { remove } = await import("../../../../../src/modules/notes/v1/notesController");
    await remove(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { message: "Note deleted" } })
    );
  });

  it("remove returns 404 when not found", async () => {
    mockSoftDeleteNote.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { remove } = await import("../../../../../src/modules/notes/v1/notesController");
    await remove(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("search returns 200 with results", async () => {
    mockSearchNotes.mockResolvedValueOnce([createSampleNote()]);
    mockReq.query = { q: "test" };
    const { search } = await import("../../../../../src/modules/notes/v1/notesController");
    await search(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("pin returns 200 with pinned note", async () => {
    mockTogglePinNote.mockResolvedValueOnce(createSampleNote({ is_pinned: true }));
    mockReq.params = { id: "1" };
    mockReq.body = { is_pinned: true };
    const { pin } = await import("../../../../../src/modules/notes/v1/notesController");
    await pin(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(200);
  });

  it("pin returns 404 when not found", async () => {
    mockTogglePinNote.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { pin } = await import("../../../../../src/modules/notes/v1/notesController");
    await pin(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("copySingleNote returns 201 with copied note", async () => {
    mockCopyNote.mockResolvedValueOnce(createSampleNote({ id: 2 }));
    mockReq.params = { id: "1" };
    const { copySingleNote } = await import("../../../../../src/modules/notes/v1/notesController");
    await copySingleNote(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(201);
  });

  it("copySingleNote returns 404 when source not found", async () => {
    mockCopyNote.mockResolvedValueOnce(undefined);
    mockReq.params = { id: "999" };
    const { copySingleNote } = await import("../../../../../src/modules/notes/v1/notesController");
    await copySingleNote(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });
});
