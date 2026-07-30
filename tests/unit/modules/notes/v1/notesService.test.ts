import { describe, it, expect, vi, beforeEach } from "vitest";
import { createSampleNote } from "../../../../fixtures/sample-db-rows";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));

describe("modules/notes/v1/notesService", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("createNote inserts with default folder and category", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote()] });
    const { createNote } = await import("../../../../../src/modules/notes/v1/notesService");
    const result = await createNote(1, { title: "Test" });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO notes"),
      [1, "Test", null, [], "General", "Note"]
    );
    expect(result).toBeDefined();
  });

  it("createNote uses provided folder and category", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote({ folder: "Work", category: "Idea" })] });
    const { createNote } = await import("../../../../../src/modules/notes/v1/notesService");
    await createNote(1, { title: "Test", folder: "Work", category: "Idea" });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.any(String),
      [1, "Test", null, [], "Work", "Idea"]
    );
  });

  it("getAllNotes queries non-deleted notes only", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote()] });
    const { getAllNotes } = await import("../../../../../src/modules/notes/v1/notesService");
    await getAllNotes(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("deleted_at IS NULL"),
      [1]
    );
  });

  it("getAllNotes orders by pinned first then created_at DESC", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { getAllNotes } = await import("../../../../../src/modules/notes/v1/notesService");
    await getAllNotes(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("ORDER BY is_pinned DESC, created_at DESC"),
      expect.any(Array)
    );
  });

  it("getNoteById returns note for valid id+userId", async () => {
    const note = createSampleNote({ id: 5 });
    mockQuery.mockResolvedValueOnce({ rows: [note] });
    const { getNoteById } = await import("../../../../../src/modules/notes/v1/notesService");
    const result = await getNoteById(5, 1);
    expect(result).toEqual(note);
  });

  it("getNoteById returns undefined for wrong user", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { getNoteById } = await import("../../../../../src/modules/notes/v1/notesService");
    const result = await getNoteById(5, 999);
    expect(result).toBeUndefined();
  });

  it("updateNote builds dynamic SQL", async () => {
    const note = createSampleNote({ title: "Updated", content: "New content" });
    mockQuery.mockResolvedValueOnce({ rows: [note] });
    const { updateNote } = await import("../../../../../src/modules/notes/v1/notesService");
    await updateNote(1, 1, { title: "Updated", content: "New content" });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("$1"),
      ["Updated", "New content", 1, 1]
    );
  });

  it("updateNote returns undefined when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { updateNote } = await import("../../../../../src/modules/notes/v1/notesService");
    const result = await updateNote(999, 1, { title: "Nope" });
    expect(result).toBeUndefined();
  });

  it("softDeleteNote sets deleted_at", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote()] });
    const { softDeleteNote } = await import("../../../../../src/modules/notes/v1/notesService");
    await softDeleteNote(1, 1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("deleted_at = NOW()"),
      [1, 1]
    );
  });

  it("searchNotes uses ILIKE", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { searchNotes } = await import("../../../../../src/modules/notes/v1/notesService");
    await searchNotes(1, "keyword");
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("ILIKE"),
      [1, "%keyword%"]
    );
  });

  it("togglePinNote sets is_pinned", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote({ is_pinned: true })] });
    const { togglePinNote } = await import("../../../../../src/modules/notes/v1/notesService");
    await togglePinNote(1, 1, true);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("is_pinned = $1"),
      [true, 1, 1]
    );
  });

  it("copyNote uses COALESCE for folder and category", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleNote({ id: 2 })] });
    const { copyNote } = await import("../../../../../src/modules/notes/v1/notesService");
    await copyNote(1, 1, { folder: "Copied" });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("COALESCE($3, folder)"),
      [1, 1, "Copied", null]
    );
  });
});
