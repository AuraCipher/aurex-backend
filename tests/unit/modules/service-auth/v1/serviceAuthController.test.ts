import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

vi.mock("../../../../../src/modules/service-auth/v1/serviceAuthService", () => ({
  issueCapabilityToken: vi.fn().mockReturnValue({ token: "mock-cap-token", jti: "mock-uuid" }),
}));

vi.mock("../../../../../src/modules/service-auth/v1/endUserJwt", () => ({
  resolveEndUserJwt: vi.fn(),
}));

vi.mock("../../../../../src/modules/service-auth/v1/auditService", () => ({
  writeAuditEntry: vi.fn(),
}));

describe("modules/service-auth/v1/serviceAuthController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;
  let resolveEndUserJwt: any;
  let issueCapabilityToken: any;

  beforeEach(async () => {
    ({ resolveEndUserJwt } = await import("../../../../../src/modules/service-auth/v1/endUserJwt"));
    ({ issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService"));

    mockReq = createMockReq({
      // Body uid is intentionally ABSENT/forged — Node must derive identity from
      // the verified end-user JWT, never from the body.
      body: { scope: "notes:list", tid: "trace-123", uid: 999 },
      headers: {
        "x-end-user-token": "mock-end-user-jwt",
        "user-agent": "test-agent",
      },
      ip: "127.0.0.1",
    });
    mockRes = createMockRes();
    mockNext = createMockNext();

    resolveEndUserJwt.mockReset();
    resolveEndUserJwt.mockResolvedValue(1);
    vi.clearAllMocks();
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

  it("issueToken returns 401 when X-End-User-Token missing", async () => {
    delete mockReq.headers["x-end-user-token"];
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({ error: "Missing end-user token" });
    expect(issueCapabilityToken).not.toHaveBeenCalled();
  });

  it("issueToken returns 401 when end-user JWT invalid or expired", async () => {
    resolveEndUserJwt.mockRejectedValue(new Error("invalid or expired end-user token"));
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(401);
    expect(mockRes.json).toHaveBeenCalledWith({ error: "Invalid or expired end-user token" });
    expect(issueCapabilityToken).not.toHaveBeenCalled();
  });

  it("issueToken rejects with 403 when source IP not allowed", async () => {
    mockReq.ip = "10.0.0.5";
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(403);
    expect(mockRes.json).toHaveBeenCalledWith({ error: "Forbidden source address" });
  });

  it("issueToken rejects with 403 when scope not allowed", async () => {
    mockReq.body.scope = "sys:admin";
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(403);
    expect(mockRes.json).toHaveBeenCalledWith({ error: "Scope not allowed" });
  });

  it("issueToken returns 200, minting a token with the VERIFIED uid (body uid ignored)", async () => {
    // Forge the body uid to a different value than the verified JWT owner.
    mockReq.body.uid = 999;
    const { issueToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthController");
    await issueToken(mockReq, mockRes, mockNext);
    expect(resolveEndUserJwt).toHaveBeenCalledWith("mock-end-user-jwt", mockReq.headers);
    // Must use the resolved uid (1), never the forged body uid (999).
    expect(issueCapabilityToken).toHaveBeenCalledWith(1, "notes:list", "trace-123", undefined);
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