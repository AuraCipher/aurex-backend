import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const { mockHash, mockCompare } = createBcryptModule();
const mockQuery = vi.fn();
const mockSign = vi.fn(() => "mock-jwt-token");

vi.mock("../../../../../src/modules/auth/v1/registrationController", () => ({}));
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));
vi.mock("bcryptjs", () => ({ hash: mockHash, compare: mockCompare, default: { hash: mockHash, compare: mockCompare } }));
vi.mock("jsonwebtoken", () => ({ default: { sign: mockSign, verify: vi.fn() }, sign: mockSign, verify: vi.fn() }));

describe("modules/auth/v1/loginController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { identifier: "test@example.com", password: "correctpassword" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 200 with token and user data for valid credentials", async () => {
    const sampleUser = createSampleUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [sampleUser] });
    mockCompare.mockResolvedValueOnce(true);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        token: "mock-jwt-token",
        user: expect.objectContaining({ id: sampleUser.id, email: sampleUser.email }),
      })
    );
  });

  it("calls next(401) for non-existent user", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("calls next(401) for wrong password", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleUser()] });
    mockCompare.mockResolvedValueOnce(false);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("sets first_login_completed on first login", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [createSampleUser({ first_login_completed: false })] })
      .mockResolvedValueOnce({ rows: [] });
    mockCompare.mockResolvedValueOnce(true);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      "UPDATE users SET first_login_completed = TRUE WHERE id = $1",
      [1]
    );
  });

  it("generates JWT with user id payload", async () => {
    const sampleUser = createSampleUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [sampleUser] });
    mockCompare.mockResolvedValueOnce(true);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockSign).toHaveBeenCalledWith({ id: 1 }, expect.any(String), { expiresIn: "7d" });
  });

  it("queries by email OR username", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [createSampleUser()] });
    mockCompare.mockResolvedValueOnce(true);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("WHERE email = $1 OR username = $1"),
      ["test@example.com"]
    );
  });

  it("calls next(error) on DB query failure", async () => {
    const dbError = new Error("DB error");
    mockQuery.mockRejectedValueOnce(dbError);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });
});
