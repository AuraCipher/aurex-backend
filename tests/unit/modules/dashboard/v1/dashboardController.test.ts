import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/dashboard/v1/dashboardController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
  });

  it("returns 200 with message 'Dashboard'", async () => {
    const { dashboard } = await import("../../../../../src/modules/dashboard/v1/dashboardController");
    await dashboard(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith({ message: "Dashboard" });
  });
});
