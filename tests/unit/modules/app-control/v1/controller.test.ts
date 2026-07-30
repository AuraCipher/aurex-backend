import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockGetControlMethod = vi.fn();
const mockGetSupportedApps = vi.fn();
const mockGetRegistryDetails = vi.fn();
const mockExecute = vi.fn();

vi.mock("../../../../../src/modules/app-control/v1/registry", () => ({
  getControlMethod: mockGetControlMethod,
  getSupportedApps: mockGetSupportedApps,
  getRegistryDetails: mockGetRegistryDetails,
}));

vi.mock("../../../../../src/modules/app-control/v1/methods/PlatformMethod", () => ({
  PlatformMethod: vi.fn().mockImplementation(() => ({ execute: mockExecute })),
}));

vi.mock("../../../../../src/modules/app-control/v1/methods/ApiMethod", () => ({
  ApiMethod: vi.fn().mockImplementation(() => ({ execute: mockExecute })),
}));

vi.mock("../../../../../src/modules/app-control/v1/methods/SeleniumMethod", () => ({
  SeleniumMethod: vi.fn().mockImplementation(() => ({ execute: mockExecute })),
}));

describe("modules/app-control/v1/controller", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, body: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  describe("validateExecute", () => {
    it("calls next() with valid input", async () => {
      mockReq.body = { app: "whatsapp", action: "open" };
      const { validateExecute } = await import("../../../../../src/modules/app-control/v1/controller");
      validateExecute(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("returns 400 when app is missing", async () => {
      mockReq.body = { action: "open" };
      const { validateExecute } = await import("../../../../../src/modules/app-control/v1/controller");
      validateExecute(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("returns 400 when action is missing", async () => {
      mockReq.body = { app: "whatsapp" };
      const { validateExecute } = await import("../../../../../src/modules/app-control/v1/controller");
      validateExecute(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("returns structured errors on validation failure", async () => {
      mockReq.body = {};
      const { validateExecute } = await import("../../../../../src/modules/app-control/v1/controller");
      validateExecute(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: false, errors: expect.any(Array) })
      );
    });

    it("trims whitespace from app name", async () => {
      mockReq.body = { app: "  whatsapp  ", action: "open" };
      const { validateExecute } = await import("../../../../../src/modules/app-control/v1/controller");
      validateExecute(mockReq, mockRes, mockNext);
      expect(mockReq.body.app).toBe("whatsapp");
    });
  });

  describe("execute", () => {
    it("returns 400 for unsupported app", async () => {
      mockGetControlMethod.mockReturnValueOnce(null);
      mockGetSupportedApps.mockReturnValueOnce(["whatsapp", "instagram"]);
      mockReq.body = { app: "unknown-app", action: "open" };
      const { execute } = await import("../../../../../src/modules/app-control/v1/controller");
      await execute(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain("Unsupported app");
    });

    it("returns 200 with result for supported app", async () => {
      mockGetControlMethod.mockReturnValueOnce("platform");
      mockExecute.mockResolvedValueOnce({
        success: true,
        data: { package: "com.whatsapp" },
        error: null,
      });
      mockReq.body = { app: "whatsapp", action: "open" };
      const { execute } = await import("../../../../../src/modules/app-control/v1/controller");
      await execute(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ app: "whatsapp", action: "open" }),
        })
      );
    });

    it("injects app name into params if missing", async () => {
      mockGetControlMethod.mockReturnValueOnce("platform");
      mockExecute.mockResolvedValueOnce({ success: true, data: {}, error: null });
      mockReq.body = { app: "whatsapp", action: "open" };
      const { execute } = await import("../../../../../src/modules/app-control/v1/controller");
      await execute(mockReq, mockRes, mockNext);
      expect(mockExecute).toHaveBeenCalledWith(
        "open",
        expect.objectContaining({ app: "whatsapp" })
      );
    });
  });

  describe("supportedApps", () => {
    it("returns list of supported apps", async () => {
      mockGetRegistryDetails.mockReturnValueOnce({
        whatsapp: "platform",
        telegram: "api",
      });
      const { supportedApps } = await import("../../../../../src/modules/app-control/v1/controller");
      await supportedApps(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({ total: 2 }),
        })
      );
    });
  });
});
