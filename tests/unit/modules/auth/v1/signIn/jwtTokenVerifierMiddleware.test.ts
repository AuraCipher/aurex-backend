import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockVerify = vi.fn();
vi.mock("../../../../../../src/shared/config/config", () => ({
  config: { jwt_secret: "test-jwt-secret-for-testing-only" },
}));
vi.mock("jsonwebtoken", () => ({ default: { verify: mockVerify }, verify: mockVerify }));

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

  it("sets req.userId and calls next() for valid token", async () => {
    mockVerify.mockReturnValueOnce({ id: 42 });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    expect(mockReq.userId).toBe(42);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("returns 401 when Authorization header missing", async () => {
    mockReq.headers.authorization = undefined;

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("No token provided");
  });

  it("returns 401 when header does not start with Bearer", async () => {
    mockReq.headers.authorization = "Basic somehash";

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("returns 401 when token part is empty", async () => {
    mockReq.headers.authorization = "Bearer ";

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Malformed token");
  });

  it("returns 401 when token is expired", async () => {
    const jwtError = new Error("jwt expired");
    jwtError.name = "TokenExpiredError";
    mockVerify.mockImplementationOnce(() => { throw jwtError; });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Invalid or expired token");
  });

  it("returns 401 when token is invalid", async () => {
    mockVerify.mockImplementationOnce(() => { throw new Error("invalid signature"); });

    const { jwtTokenVerifier } = await import("../../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware");
    jwtTokenVerifier(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });
});
