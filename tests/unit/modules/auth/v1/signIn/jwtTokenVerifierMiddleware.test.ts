import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockGetSession = vi.fn();
const mockQuery = vi.fn();

vi.mock("../../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: mockGetSession } },
}));
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/auth/v1/signIn/jwtTokenVerifierMiddleware", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ headers: { authorization: "Bearer valid.jwt.token" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("sets req.userId from business_user_id and calls next() for valid session", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "better-uuid", business_user_id: 42 } });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    expect(mockReq.userId).toBe(42);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("resolves int id via reverse lookup when business_user_id absent", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "better-uuid" } });
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 7 }] });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      "SELECT id FROM users WHERE better_auth_user_id = $1 LIMIT 1",
      ["better-uuid"]
    );
    expect(mockReq.userId).toBe(7);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("returns 401 when Authorization header missing", async () => {
    mockReq.headers.authorization = undefined;

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("No token provided");
  });

  it("returns 401 when header does not start with Bearer", async () => {
    mockReq.headers.authorization = "Basic somehash";

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("returns 401 when token part is empty", async () => {
    mockReq.headers.authorization = "Bearer ";

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Malformed token");
  });

  it("returns 401 when no session/user is resolved", async () => {
    mockGetSession.mockResolvedValueOnce({ user: null });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Invalid or expired token");
  });

  it("returns 401 when getSession throws", async () => {
    mockGetSession.mockImplementationOnce(() => { throw new Error("expired"); });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Invalid or expired token");
  });

  it("returns 401 when int id cannot be resolved", async () => {
    mockGetSession.mockResolvedValueOnce({ user: { id: "better-uuid" } });
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    await jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  // ── Absolute session ceiling ───────────────────────────────────────────────
  // better-auth's sliding window has no native maximum, so a session refreshed
  // by activity would otherwise live forever.
  describe("absolute session max age", () => {
    const daysAgo = (days: number): Date => new Date(Date.now() - days * 86400 * 1000);

    it("rejects a session created past the absolute ceiling, even though it is still unexpired", async () => {
      const { config } = await import("../../../../../../src/shared/config/config");
      const pastCeiling = daysAgo(config.session_absolute_max_seconds / 86400 + 1);
      mockGetSession.mockResolvedValueOnce({
        user: { id: "better-uuid", business_user_id: 42 },
        // expiresAt is in the FUTURE — the sliding window kept it alive.
        session: { createdAt: pastCeiling, expiresAt: new Date(Date.now() + 86400 * 1000) },
      });

      const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
      await jwtTokenVerifier(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(401);
      expect(error.message).toContain("Session expired");
      expect(error.code).toBe("session_max_age_exceeded");
      // The session's business_user_id (42) was never assigned — the request is
      // rejected before identity resolution, so req.userId keeps its fixture value.
      expect(mockReq.userId).not.toBe(42);
    });

    it("accepts a session created within the ceiling", async () => {
      mockGetSession.mockResolvedValueOnce({
        user: { id: "better-uuid", business_user_id: 42 },
        session: { createdAt: daysAgo(1) },
      });

      const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
      await jwtTokenVerifier(mockReq, mockRes, mockNext);

      expect(mockReq.userId).toBe(42);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it("accepts an ISO-string createdAt (kysely may return it unparsed)", async () => {
      mockGetSession.mockResolvedValueOnce({
        user: { id: "better-uuid", business_user_id: 42 },
        session: { createdAt: daysAgo(2).toISOString() },
      });

      const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
      await jwtTokenVerifier(mockReq, mockRes, mockNext);

      expect(mockReq.userId).toBe(42);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it("does not lock out a session whose createdAt is missing or unreadable", async () => {
      mockGetSession.mockResolvedValueOnce({
        user: { id: "better-uuid", business_user_id: 42 },
        session: { createdAt: "not-a-date" },
      });

      const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
      await jwtTokenVerifier(mockReq, mockRes, mockNext);

      expect(mockReq.userId).toBe(42);
      expect(mockNext).toHaveBeenCalledWith();
    });
  });
});