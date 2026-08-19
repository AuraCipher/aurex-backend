import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockGetSecurityActivity = vi.fn();

vi.mock("../../../../../src/shared/activity-log/service", () => ({
  getSecurityActivity: mockGetSecurityActivity,
}));

describe("modules/auth/v1/securityActivityController", () => {
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 200 with activity rows and pagination, passing req.userId through", async () => {
    const rows = [
      {
        id: 1,
        event_type: "login.new_device",
        category: "login",
        outcome: "success",
        created_at: new Date("2026-01-01"),
      },
    ];
    mockGetSecurityActivity.mockResolvedValueOnce({ rows, total: 1 });

    const { getSecurityActivityController } = await import(
      "../../../../../src/modules/auth/v1/securityActivityController"
    );
    await getSecurityActivityController(createMockReq({ userId: 3, query: {} }), mockRes, mockNext);

    expect(mockGetSecurityActivity).toHaveBeenCalledWith(3, { limit: 50, offset: 0 });
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith({
      success: true,
      activity: rows,
      pagination: { limit: 50, offset: 0, total: 1 },
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("parses limit/offset from the query string", async () => {
    mockGetSecurityActivity.mockResolvedValueOnce({ rows: [], total: 0 });

    const { getSecurityActivityController } = await import(
      "../../../../../src/modules/auth/v1/securityActivityController"
    );
    await getSecurityActivityController(
      createMockReq({ userId: 3, query: { limit: "10", offset: "20" } }),
      mockRes,
      mockNext
    );

    expect(mockGetSecurityActivity).toHaveBeenCalledWith(3, { limit: 10, offset: 20 });
  });

  it("→ 401 when req.userId is missing", async () => {
    const { getSecurityActivityController } = await import(
      "../../../../../src/modules/auth/v1/securityActivityController"
    );
    await getSecurityActivityController(createMockReq({ userId: undefined }), mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(mockGetSecurityActivity).not.toHaveBeenCalled();
  });

  it("forwards service rejection to next(error)", async () => {
    const boom = new Error("boom");
    mockGetSecurityActivity.mockRejectedValueOnce(boom);

    const { getSecurityActivityController } = await import(
      "../../../../../src/modules/auth/v1/securityActivityController"
    );
    await getSecurityActivityController(createMockReq({ userId: 3, query: {} }), mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(boom);
  });
});
