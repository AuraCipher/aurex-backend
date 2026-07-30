import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetSystemTelemetry = vi.fn();
const mockGetAdminStats = vi.fn();
const mockGetRegistrationTrends = vi.fn();
const mockGetVoiceVerificationStats = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryService", () => ({
  getSystemTelemetry: mockGetSystemTelemetry,
  getAdminStats: mockGetAdminStats,
  getRegistrationTrends: mockGetRegistrationTrends,
  getVoiceVerificationStats: mockGetVoiceVerificationStats,
}));

describe("modules/admin/v1/telemetry/AdminTelemetryController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("getTelemetry returns system telemetry", async () => {
    mockGetSystemTelemetry.mockResolvedValueOnce({ db_link_load: "5.0", cpu_usage: "5.0" });
    const controller = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryController");
    await controller.getTelemetry(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getStats returns admin stats", async () => {
    mockGetAdminStats.mockResolvedValueOnce({ users: 10, notes: 100, vaults: 5, passwords: 200 });
    const controller = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryController");
    await controller.getStats(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getRegistrationAnalytics returns trends with default days", async () => {
    mockGetRegistrationTrends.mockResolvedValueOnce([{ date: new Date(), count: 5 }]);
    const controller = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryController");
    await controller.getRegistrationAnalytics(mockReq, mockRes, mockNext);
    expect(mockGetRegistrationTrends).toHaveBeenCalledWith(30);
  });

  it("getRegistrationAnalytics uses days from query", async () => {
    mockGetRegistrationTrends.mockResolvedValueOnce([]);
    mockReq.query = { days: "7" };
    const controller = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryController");
    await controller.getRegistrationAnalytics(mockReq, mockRes, mockNext);
    expect(mockGetRegistrationTrends).toHaveBeenCalledWith(7);
  });

  it("getVoiceVerificationAnalytics returns stats", async () => {
    mockGetVoiceVerificationStats.mockResolvedValueOnce({ success: 80, failure: 20 });
    const controller = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryController");
    await controller.getVoiceVerificationAnalytics(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });
});
