import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));

describe("modules/auth/v1/getMeController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1 });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 200 with user data", async () => {
    const user = createSampleUser();
    mockQuery.mockResolvedValueOnce({ rows: [user] });

    const { getMe } = await import("../../../../../src/modules/auth/v1/getMeController");
    await getMe(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, user })
    );
  });

  it("returns 404 when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { getMe } = await import("../../../../../src/modules/auth/v1/getMeController");
    await getMe(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("calls next(error) on DB failure", async () => {
    const dbError = new Error("Query failed");
    mockQuery.mockRejectedValueOnce(dbError);

    const { getMe } = await import("../../../../../src/modules/auth/v1/getMeController");
    await getMe(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });
});
