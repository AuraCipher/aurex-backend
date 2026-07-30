import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

// ── Audit mock ──
vi.mock("../../../../../src/modules/service-auth/v1/auditService", () => ({
  writeAuditEntry: vi.fn(),
}));

// ── Service auth service mock (for verifyCapabilityToken control) ──
const mockVerifyCapabilityToken = vi.fn();
vi.mock("../../../../../src/modules/service-auth/v1/serviceAuthService", () => ({
  verifyCapabilityToken: mockVerifyCapabilityToken,
  safeCompare: vi.fn((a: string, b: string) => a === b),
}));

// ── JWT verifier mock (for dualAuth Bearer fallback) ──
const mockJwtTokenVerifier = vi.fn();
vi.mock("../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware", () => ({
  jwtTokenVerifier: mockJwtTokenVerifier,
}));

describe("modules/service-auth/v1/serviceAuthMiddleware", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  // ── requireServiceToken ───────────────────────────────────────

  describe("requireServiceToken", () => {
    it("returns 401 when no service token header is present", async () => {
      const { requireServiceToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await requireServiceToken("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
      expect(error.message).toContain("Missing service token");
    });

    it("returns 403 when token is invalid", async () => {
      mockVerifyCapabilityToken.mockResolvedValueOnce({ valid: false, reason: "invalid signature" });
      mockReq.headers["x-service-token"] = "invalid-token";
      const { requireServiceToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await requireServiceToken("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.message).toContain("invalid signature");
    });

    it("sets req.userId, req.traceId, req.tokenRid on successful verification", async () => {
      mockVerifyCapabilityToken.mockResolvedValueOnce({
        valid: true,
        payload: { uid: 42, tid: "trace-abc", rid: "resource-7", sub: "notes:*", iss: "aurex-backend", jti: "uuid", exp: 9999999999 },
      });
      mockReq.headers["x-service-token"] = "valid-token";
      const { requireServiceToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await requireServiceToken("notes:*")(mockReq, mockRes, mockNext);
      expect(mockReq.userId).toBe(42);
      expect(mockReq.traceId).toBe("trace-abc");
      expect(mockReq.tokenRid).toBe("resource-7");
      expect(mockNext).toHaveBeenCalledWith();
    });

    it("handles exception gracefully by returning 500", async () => {
      mockVerifyCapabilityToken.mockRejectedValueOnce(new Error("Unexpected crash"));
      mockReq.headers["x-service-token"] = "trigger-exception";
      const { requireServiceToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await requireServiceToken("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(500);
      expect(error.message).toContain("Service token verification failed");
    });
  });

  // ── internalApiKeyGuard ─────────────────────────────────────

  describe("internalApiKeyGuard", () => {
    it("calls next() with valid key", async () => {
      mockReq.headers["x-internal-api-key"] = "dev-internal-key";
      const { internalApiKeyGuard } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      internalApiKeyGuard(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it("returns 401 with invalid key", async () => {
      mockReq.headers["x-internal-api-key"] = "wrong-key";
      const { internalApiKeyGuard } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      internalApiKeyGuard(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
      expect(error.message).toContain("Invalid internal API key");
    });

    it("returns 401 when no key header provided", async () => {
      const { internalApiKeyGuard } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      internalApiKeyGuard(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
    });
  });

  // ── dualAuth ─────────────────────────────────────────────────

  describe("dualAuth", () => {
    it("returns 401 when no authentication provided (no header at all)", async () => {
      mockReq.headers = {};
      const { dualAuth } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await dualAuth("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
      expect(error.message).toContain("Authentication required");
    });

    it("prefers service token and passes when validation succeeds", async () => {
      mockVerifyCapabilityToken.mockResolvedValueOnce({
        valid: true,
        payload: { uid: 1, tid: "trace-dual", rid: undefined, sub: "notes:*", iss: "aurex-backend", jti: "uuid", exp: 9999999999 },
      });
      mockReq.headers["x-service-token"] = "valid-service-token";
      mockReq.headers.authorization = "Bearer some-user-token";
      const { dualAuth } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await dualAuth("notes:*")(mockReq, mockRes, mockNext);
      // Service token was used, not Bearer
      expect(mockVerifyCapabilityToken).toHaveBeenCalled();
      expect(mockJwtTokenVerifier).not.toHaveBeenCalled();
      expect(mockReq.userId).toBe(1);
      expect(mockReq.traceId).toBe("trace-dual");
      expect(mockNext).toHaveBeenCalledWith();
    });

    it("returns 403 when service token validation fails", async () => {
      mockVerifyCapabilityToken.mockResolvedValueOnce({ valid: false, reason: "scope mismatch" });
      mockReq.headers["x-service-token"] = "invalid-scope-token";
      const { dualAuth } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await dualAuth("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.message).toContain("scope mismatch");
    });

    it("falls back to JWT Bearer token when no service token", async () => {
      mockJwtTokenVerifier.mockImplementation((_req: any, _res: any, next: any) => next());
      mockReq.headers.authorization = "Bearer valid-user-jwt";
      const { dualAuth } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await dualAuth("notes:*")(mockReq, mockRes, mockNext);
      expect(mockJwtTokenVerifier).toHaveBeenCalled();
      expect(mockVerifyCapabilityToken).not.toHaveBeenCalled();
    });

    it("returns 401 when Bearer token header is malformed", async () => {
      mockReq.headers.authorization = "Basic credentials";
      const { dualAuth } = await import("../../../../../src/modules/service-auth/v1/serviceAuthMiddleware");
      await dualAuth("notes:*")(mockReq, mockRes, mockNext);
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
    });
  });
});
