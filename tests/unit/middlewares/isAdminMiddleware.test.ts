import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../fixtures/mock-express";

const mockQuery = vi.fn();

vi.mock("../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("middlewares/isAdminMiddleware", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1 });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 401 when req.userId is missing", async () => {
    mockReq.userId = undefined;

    const { isAdmin } = await import("../../../src/middlewares/isAdminMiddleware");
    await isAdmin(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Unauthorized");
  });

  it("returns 403 when user not found in database", async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    const { isAdmin } = await import("../../../src/middlewares/isAdminMiddleware");
    await isAdmin(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.message).toContain("Admin privileges");
  });

  it("returns 403 when user is not admin", async () => {
    mockQuery.mockResolvedValue({ rows: [{ is_admin: false }] });

    const { isAdmin } = await import("../../../src/middlewares/isAdminMiddleware");
    await isAdmin(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.message).toContain("Admin privileges");
  });

  it("calls next() when user is admin", async () => {
    mockQuery.mockResolvedValue({ rows: [{ is_admin: true }] });

    const { isAdmin } = await import("../../../src/middlewares/isAdminMiddleware");
    await isAdmin(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it("calls next(error) on database query failure", async () => {
    const dbError = new Error("DB connection lost");
    mockQuery.mockRejectedValue(dbError);

    const { isAdmin } = await import("../../../src/middlewares/isAdminMiddleware");
    await isAdmin(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });
});
