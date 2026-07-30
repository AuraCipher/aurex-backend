import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

vi.mock("../../../../../src/modules/service-auth/v1/serviceAuthService", () => ({
  issueCapabilityToken: vi.fn().mockReturnValue({ token: "mock-cap-token", jti: "mock-uuid" }),
}));

describe("modules/service-auth/v1/serviceAuthController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { uid: 1, scope: "notes:list", tid: "trace-123" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("issueToken returns 400 when uid missing", async () => {
    mockReq.body.uid = undefined;
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockRes.json).toHaveBeenCalledWith({ error: "uid, scope, and tid are required" });
  });

  it("issueToken returns 400 when scope missing", async () => {
    mockReq.body.scope = undefined;
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("issueToken returns 400 when tid missing", async () => {
    mockReq.body.tid = undefined;
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(400);
  });

  it("issueToken returns 200 with token for valid request", async () => {
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ token: "mock-cap-token", jti: "mock-uuid", exp_in: expect.any(Number) })
    );
  });

  it("health returns 200 with status ok", async () => {
    const { health } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await health(mockReq, mockRes);
    expect(mockRes.json).toHaveBeenCalledWith({ status: "ok", service: "service-auth" });
  });
});
