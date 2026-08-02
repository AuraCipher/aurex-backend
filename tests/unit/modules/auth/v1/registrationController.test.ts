import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const { mockHash } = createBcryptModule();
const mockQuery = vi.fn();
const mockSignUpEmail = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));
vi.mock("bcryptjs", () => ({ hash: mockHash, compare: vi.fn().mockResolvedValue(true), default: { hash: mockHash, compare: vi.fn().mockResolvedValue(true) } }));
vi.mock("../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { signUpEmail: mockSignUpEmail } },
}));

describe("modules/auth/v1/registrationController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { first_name: "John", last_name: "Doe", username: "johndoe", email: "john@example.com", password: "Str0ng!Pass", date_of_birth: "2000-01-01" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("creates user and returns 201 with user data", async () => {
    const sampleUser = createSampleUser();
    mockQuery
      .mockResolvedValueOnce({ rows: [sampleUser] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "better-uuid" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        message: "User created successfully",
        data: expect.objectContaining({ id: sampleUser.id, username: sampleUser.username, email: sampleUser.email }),
      })
    );
  });

  it("hashes password with bcrypt hash and salt rounds 12", async () => {
    const sampleUser = createSampleUser();
    mockQuery
      .mockResolvedValueOnce({ rows: [sampleUser] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockHash).toHaveBeenCalledWith("Str0ng!Pass", 12);
  });

  it("invokes better-auth signUpEmail and backfills better_auth_user_id", async () => {
    const sampleUser = createSampleUser();
    mockQuery
      .mockResolvedValueOnce({ rows: [sampleUser] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "better-auth-uuid" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockSignUpEmail).toHaveBeenCalledWith({
      body: { name: "John Doe", email: "john@example.com", password: "Str0ng!Pass" },
    });
    expect(mockQuery).toHaveBeenCalledWith(
      "UPDATE users SET better_auth_user_id = $1 WHERE id = $2",
      ["better-auth-uuid", sampleUser.id]
    );
  });

  it("calls next(error) and deletes the orphaned users row when better-auth signup fails", async () => {
    const sampleUser = createSampleUser();
    mockQuery.mockResolvedValueOnce({ rows: [sampleUser] });
    mockSignUpEmail.mockRejectedValueOnce(new Error("signup failed"));

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith("DELETE FROM users WHERE id = $1", [sampleUser.id]);
    const error = mockNext.mock.calls[0][0];
    expect(error.message).toContain("signup failed");
  });

  it("calls next(error) on DB failure", async () => {
    const dbError = new Error("DB connection failed");
    mockQuery.mockRejectedValueOnce(dbError);

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });

  it("passes date_of_birth to the INSERT query", async () => {
    const sampleUser = createSampleUser();
    mockQuery
      .mockResolvedValueOnce({ rows: [sampleUser] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO users"),
      expect.arrayContaining(["John", "Doe", "johndoe", "john@example.com", expect.any(String), "2000-01-01"])
    );
  });

  it("extracts createdAt from created_at field", async () => {
    const sampleUser = createSampleUser();
    mockQuery
      .mockResolvedValueOnce({ rows: [sampleUser] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ createdAt: sampleUser.created_at }),
      })
    );
  });
});