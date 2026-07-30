import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/notes/v1/notesValidation", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;
  let validateCreateNote: any;
  let validateUpdateNote: any;
  let validatePinNote: any;
  let validateSearchQuery: any;
  let validateNoteIdParam: any;

  beforeEach(async () => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    const mod = await import("../../../../../src/modules/notes/v1/notesValidation");
    validateCreateNote = mod.validateCreateNote;
    validateUpdateNote = mod.validateUpdateNote;
    validatePinNote = mod.validatePinNote;
    validateSearchQuery = mod.validateSearchQuery;
    validateNoteIdParam = mod.validateNoteIdParam;
  });

  it("validateCreateNote passes with valid data", () => {
    mockReq.body = { title: "My Note", content: "Some content", tags: ["tag1"], folder: "Work", category: "Idea" };
    validateCreateNote(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validateCreateNote rejects empty title", () => {
    mockReq.body = { title: "" };
    validateCreateNote(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("validateCreateNote passes with optional fields omitted", () => {
    mockReq.body = { title: "Minimal Note" };
    validateCreateNote(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validateUpdateNote passes with partial update", () => {
    mockReq.body = { title: "Updated Title" };
    validateUpdateNote(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validateUpdateNote accepts is_pinned boolean", () => {
    mockReq.body = { is_pinned: true };
    validateUpdateNote(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validatePinNote passes with boolean is_pinned", () => {
    mockReq.body = { is_pinned: true };
    validatePinNote(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validatePinNote rejects missing is_pinned", () => {
    mockReq.body = {};
    validatePinNote(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("validateSearchQuery passes with valid q", () => {
    mockReq.query = { q: "search term" };
    validateSearchQuery(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validateSearchQuery rejects empty q", () => {
    mockReq.query = { q: "" };
    validateSearchQuery(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("validateNoteIdParam passes with numeric id", () => {
    mockReq.params = { id: "42" };
    validateNoteIdParam(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("validateNoteIdParam rejects non-numeric id", () => {
    mockReq.params = { id: "abc" };
    validateNoteIdParam(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("validateCreateNote rejects title > 255", () => {
    mockReq.body = { title: "x".repeat(256) };
    validateCreateNote(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });
});
