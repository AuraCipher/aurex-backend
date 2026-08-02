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

/**
 * Configure the mockQuery to return a sequence of resolved values for the
 * full createUser flow:
 *   1. INSERT users                        -> { rows:[sampleUser] }
 *   2. UPDATE users better_auth_user_id    -> { rowCount:1 }
 *   3. UPDATE betterusers business_user_id -> { rowCount:1 }
 *   4. issueOtp SELECT (no pending)        -> { rows:[] }
 *   5. issueOtp INSERT email_verifications -> { rowCount:1 }
 */
function mockSuccessFlow(sampleUser: any) {
  mockQuery
    .mockResolvedValueOnce({ rows: [sampleUser] })
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rowCount: 1 });
}

describe("modules/auth/v1/registrationController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { first_name: "John", last_name: "Doe", username: "johndoe", email: "john@example.com", password: "Str0ng!Pass", date_of_birth: "2000-01-01", accepted_terms: true } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("creates user and returns 201 with user data", async () => {
    const sampleUser = createSampleUser();
    mockSuccessFlow(sampleUser);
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
    mockSuccessFlow(sampleUser);
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockHash).toHaveBeenCalledWith("Str0ng!Pass", 12);
  });

  it("invokes better-auth signUpEmail and backfills better_auth_user_id", async () => {
    const sampleUser = createSampleUser();
    mockSuccessFlow(sampleUser);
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

  it("rejects when accepted_terms is missing", async () => {
    mockReq.body = { ...mockReq.body, accepted_terms: undefined };

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("terms_not_accepted");
  });

  it("passes date_of_birth accepted_terms to the INSERT query", async () => {
    const sampleUser = createSampleUser();
    mockSuccessFlow(sampleUser);
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO users"),
      expect.arrayContaining(["John", "Doe", "johndoe", "john@example.com", expect.any(String), "2000-01-01", true, expect.any(Date)])
    );
  });

  it("extracts createdAt from created_at field and appends isVerified:false additively", async () => {
    const sampleUser = createSampleUser();
    mockSuccessFlow(sampleUser);
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ createdAt: sampleUser.created_at, isVerified: false }),
      })
    );
  });

  it("stores the OTP hash and does not persist the raw code", async () => {
    const sampleUser = createSampleUser();
    mockSuccessFlow(sampleUser);
    mockSignUpEmail.mockResolvedValueOnce({ user: { id: "u" } });

    const { createUser } = await import("../../../../../src/modules/auth/v1/registrationController");
    await createUser(mockReq, mockRes, mockNext);

    const insertCall = mockQuery.mock.calls.find(
      (c: any) => typeof c[0] === "string" && c[0].includes("INSERT INTO email_verifications")
    );
    expect(insertCall).toBeDefined();
    const rawCodeArg = insertCall[1]?.[2];
    expect(rawCodeArg).not.toMatch(/^\d{6}$/);
    expect(rawCodeArg).toMatch(/^[a-f0-9]{64}$/);
  });
});