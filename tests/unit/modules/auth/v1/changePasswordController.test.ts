import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";

const { mockHash, mockCompare } = createBcryptModule();
const mockQuery = vi.fn();
const mockClient = vi.fn();
const { mockRevokeOtherSessions } = vi.hoisted(() => ({
  mockRevokeOtherSessions: vi.fn(),
}));
const mockLogEvent = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockClient, end: vi.fn() },
}));
vi.mock("bcryptjs", () => ({ hash: mockHash, compare: mockCompare, default: { hash: mockHash, compare: mockCompare } }));
vi.mock("../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { revokeOtherSessions: mockRevokeOtherSessions } },
}));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

describe("modules/auth/v1/changePasswordController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;
  let tx: any;

  beforeEach(() => {
    // transaction client: BEGIN/COMMIT/ROLLBACK + UPDATE queries
    tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }), release: vi.fn() };
    mockClient.mockResolvedValue(tx);
    mockReq = createMockReq({
      userId: 1,
      body: { current_password: "OldPass1!", new_password: "NewStr0ng!", confirm_password: "NewStr0ng!" },
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
    tx.query.mockResolvedValue({ rowCount: 1 });
    mockClient.mockResolvedValue(tx);
  });

  it("returns 200 on success", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ password_hash: "$2a$12$hash" }] });
    mockCompare.mockResolvedValueOnce(true);
    mockHash.mockResolvedValueOnce("$2a$12$newhash");

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith({ success: true, message: "Password changed successfully" });
    expect(mockClient).toHaveBeenCalled();
    expect(tx.query).toHaveBeenCalledWith("BEGIN");
    expect(tx.query).toHaveBeenCalledWith("COMMIT");
    const revokeArg = mockRevokeOtherSessions.mock.calls[0][0];
    expect(revokeArg.headers.get("authorization")).toBe("Bearer mock-jwt-token");
  });

  it("returns 400 when current_password missing", async () => {
    mockReq.body.current_password = undefined;

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.message).toContain("All fields are required");
  });

  it("returns 400 when new_password missing", async () => {
    mockReq.body.new_password = undefined;

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("returns 400 when confirm_password missing", async () => {
    mockReq.body.confirm_password = undefined;

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it("returns 400 when passwords do not match", async () => {
    mockReq.body.confirm_password = "DifferentPass1!";

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.message).toContain("do not match");
  });

  it("returns 400 when new password is too short", async () => {
    mockReq.body.new_password = "Ab1!";
    mockReq.body.confirm_password = "Ab1!";

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.message).toContain("at least 8");
  });

  it("returns 404 when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("returns 400 when current password is incorrect", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ password_hash: "$2a$12$hash" }] });
    mockCompare.mockResolvedValueOnce(false);

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.message).toContain("incorrect");
  });

  it("updates BOTH hash stores on success", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ password_hash: "$2a$12$hash" }] });
    mockCompare.mockResolvedValueOnce(true);
    mockHash.mockResolvedValueOnce("$2a$12$newhash");

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE users SET password_hash"),
      ["$2a$12$newhash", 1]
    );
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE betteraccounts"),
      ["$2a$12$newhash", 1]
    );
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs security.password_changed on success", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ password_hash: "$2a$12$hash" }] });
    mockCompare.mockResolvedValueOnce(true);
    mockHash.mockResolvedValueOnce("$2a$12$newhash");

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "security.password_changed",
        category: "security",
        outcome: "success",
        metadata: {},
      })
    );
  });

  it("logs security.password_change_failed on wrong current password", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ password_hash: "$2a$12$hash" }] });
    mockCompare.mockResolvedValueOnce(false);

    const { changePassword } = await import("../../../../../src/modules/auth/v1/changePasswordController");
    await changePassword(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "security.password_change_failed",
        category: "security",
        outcome: "failure",
        metadata: {},
      })
    );
  });
});