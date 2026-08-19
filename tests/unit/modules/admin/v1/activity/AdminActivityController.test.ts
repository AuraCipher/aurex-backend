import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetActivity = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/activity/AdminActivityService", () => ({
  getActivity: mockGetActivity,
}));

describe("modules/admin/v1/activity/AdminActivityController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 200 with { status: 'success', data }", async () => {
    mockGetActivity.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          user_id: 1,
          event_type: "login.success",
          category: "login",
          outcome: "success",
          ip_address: "1.1.1.1",
          device_id: null,
          geo_city: null,
          geo_country: null,
          risk_score: null,
          metadata: {},
          user_visible: false,
          created_at: new Date("2026-01-01"),
        },
      ],
      total: 1,
    });
    const controller = await import("../../../../../../src/modules/admin/v1/activity/AdminActivityController");
    await controller.getActivity(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("forwards query params to the service with parsed integers", async () => {
    mockGetActivity.mockResolvedValueOnce({ rows: [], total: 0 });
    mockReq.query = {
      limit: "10",
      offset: "5",
      userId: "3",
      eventType: "login.success",
      category: "login",
      outcome: "failure",
      from: "2026-01-01",
      to: "2026-01-02",
    };
    const controller = await import("../../../../../../src/modules/admin/v1/activity/AdminActivityController");
    await controller.getActivity(mockReq, mockRes, mockNext);
    expect(mockGetActivity).toHaveBeenCalledWith({
      limit: 10,
      offset: 5,
      userId: 3,
      eventType: "login.success",
      category: "login",
      outcome: "failure",
      from: "2026-01-01",
      to: "2026-01-02",
    });
  });

  it("passes undefined for absent query params", async () => {
    mockGetActivity.mockResolvedValueOnce({ rows: [], total: 0 });
    const controller = await import("../../../../../../src/modules/admin/v1/activity/AdminActivityController");
    await controller.getActivity(mockReq, mockRes, mockNext);
    expect(mockGetActivity).toHaveBeenCalledWith({
      limit: undefined,
      offset: undefined,
      userId: undefined,
      eventType: undefined,
      category: undefined,
      outcome: undefined,
      from: undefined,
      to: undefined,
    });
  });

  it("forwards service rejection to next(error)", async () => {
    const boom = new Error("boom");
    mockGetActivity.mockRejectedValueOnce(boom);
    const controller = await import("../../../../../../src/modules/admin/v1/activity/AdminActivityController");
    await controller.getActivity(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith(boom);
  });
});
