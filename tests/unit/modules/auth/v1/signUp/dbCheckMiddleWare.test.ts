import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));

describe("modules/auth/v1/signUp/dbCheckMiddleWare", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { email: "test@example.com", username: "testuser" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("calls next() when email and username are unique", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it("returns 409 when email already in use", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ email: "test@example.com", username: "other" }] });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.message).toContain("Email already in use");
  });

  it("returns 409 when username already taken", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ email: "other@example.com", username: "testuser" }] });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.message).toContain("Username already taken");
  });

  it("handles both email and username already taken", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [
      { email: "test@example.com", username: "testuser" },
    ] });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.message).toContain("Email already in use");
  });

  it("calls next(error) on DB failure", async () => {
    const dbError = new Error("DB failed");
    mockQuery.mockRejectedValueOnce(dbError);

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });

  it("queries both email and case-insensitive username in single query", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("WHERE email = $1 OR LOWER(username) = LOWER($2)"),
      ["test@example.com", "testuser"]
    );
  });

  it("reports a 409 when the stored username differs only in case", async () => {
    mockReq.body = { email: "new@example.com", username: "TestUser" };
    mockQuery.mockResolvedValueOnce({
      rows: [{ email: "other@example.com", username: "testuser" }],
    });

    const { checkUserUnique } = await import("../../../../../../src/modules/auth/v1/signUp/dbCheckMiddleWare");
    await checkUserUnique(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.message).toContain("Username already taken");
  });
});
