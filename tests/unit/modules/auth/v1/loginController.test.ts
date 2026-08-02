import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const { mockCompare } = createBcryptModule();
const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockSignInEmail = vi.fn();
const mockPair = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("bcryptjs", () => ({
  hash: vi.fn(),
  compare: mockCompare,
  default: { hash: vi.fn(), compare: mockCompare },
}));
vi.mock("../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { signInEmail: mockSignInEmail } },
}));
vi.mock("../../../../../src/shared/auth/pairBetterAuthUser", () => ({
  pairBetterAuthUser: mockPair,
}));

function pairedUser(overrides: Record<string, unknown> = {}): any {
  const user = createSampleUser(overrides as any);
  // better_auth_user_id is not on the fixture type, attach for these tests.
  (user as any).better_auth_user_id = "paired-id";
  return user;
}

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
    const sampleUser = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [sampleUser] });
    mockCompare.mockResolvedValueOnce(true);
    mockSignInEmail.mockResolvedValueOnce({ token: "better-auth-token", user: {} });

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        token: "better-auth-token",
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
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(false);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("sets first_login_completed on first login", async () => {
    const user = pairedUser({ first_login_completed: false });
    mockQuery
      .mockResolvedValueOnce({ rows: [user] })
      .mockResolvedValueOnce({ rows: [] });
    mockCompare.mockResolvedValueOnce(true);
    mockSignInEmail.mockResolvedValueOnce({ token: "t", user: {} });

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      "UPDATE users SET first_login_completed = TRUE WHERE id = $1",
      [1]
    );
  });

  it("lazily pairs a legacy user and calls signInEmail with the resolved email", async () => {
    const user = createSampleUser({ first_login_completed: true });
    (user as any).better_auth_user_id = null;
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockConnect.mockResolvedValueOnce({
      query: vi.fn().mockResolvedValue({}),
      release: vi.fn(),
    });
    mockSignInEmail.mockResolvedValueOnce({ token: "better-auth-token", user: {} });

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockConnect).toHaveBeenCalled();
    expect(mockPair).toHaveBeenCalled();
    expect(mockSignInEmail).toHaveBeenCalledWith({
      body: { email: user.email, password: "correctpassword" },
    });
  });

  it("maps a better-auth 401 to the friendly 401 message", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    const authError = new Error("invalid");
    (authError as any).statusCode = 401;
    mockSignInEmail.mockRejectedValueOnce(authError);

    const { loginUser } = await import("../../../../../src/modules/auth/v1/loginController");
    await loginUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Invalid email, username, or password");
  });

  it("queries by email OR username", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockSignInEmail.mockResolvedValueOnce({ token: "t", user: {} });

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