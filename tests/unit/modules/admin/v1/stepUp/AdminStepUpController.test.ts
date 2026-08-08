import { describe, it, expect, vi, beforeEach } from "vitest";
import createHttpError from "http-errors";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockQuery = vi.fn();
const mockIssueLoginStepUp = vi.fn();
const mockVerifyLoginStepUp = vi.fn();
const mockSendOtp = vi.fn();
const mockGetSession = vi.fn();
const mockComputeFingerprint = vi.fn();

vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));
vi.mock("../../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: mockGetSession } },
}));
vi.mock("../../../../../../src/shared/config/loginOtpService", () => ({
  issueLoginStepUp: mockIssueLoginStepUp,
  verifyLoginStepUp: mockVerifyLoginStepUp,
  resendLoginStepUp: vi.fn(),
}));
vi.mock("../../../../../../src/shared/config/emailService", () => ({
  sendOtp: mockSendOtp,
  sendNotificationEmail: vi.fn(),
}));
vi.mock("../../../../../../src/shared/device/deviceFingerprint", () => ({
  computeDeviceFingerprint: mockComputeFingerprint,
}));

describe("modules/admin/v1/stepUp/AdminStepUpController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();

    mockComputeFingerprint.mockReturnValue("fp-admin");
    mockSendOtp.mockResolvedValue(undefined);
  });

  const importController = async () =>
    await import("../../../../../../src/modules/admin/v1/stepUp/AdminStepUpController");

  it("requestStepUp returns {success, stepUpId, step_up_id, expires_in} and NEVER the code", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ email: "admin@test.com" }] });
    mockIssueLoginStepUp.mockResolvedValueOnce({
      stepUpId: "step-up-1",
      code: "654321",
      expiresIn: 600,
    });

    const { requestStepUp } = await importController();
    await requestStepUp(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith({
      success: true,
      stepUpId: "step-up-1",
      step_up_id: "step-up-1",
      expires_in: 600,
    });
    // The raw code is emailed, never echoed to the API caller (same contract as
    // the login step-up flow).
    const body = mockRes.json.mock.calls[0][0];
    expect(body).not.toHaveProperty("code");
    expect(mockSendOtp).toHaveBeenCalledWith("admin@test.com", "654321");
    // Fingerprint binding at issuance, so verify's presented fp must match.
    expect(mockComputeFingerprint).toHaveBeenCalledWith(mockReq.headers);
  });

  it("verifyStepUp consumes the reused OTP and mints the session-bound marker", async () => {
    mockReq.body = { stepUpId: "step-up-1", code: "654321" };
    mockVerifyLoginStepUp.mockResolvedValueOnce(1); // otpUserId === req.userId
    mockGetSession.mockResolvedValueOnce({ session: { id: "sess-1" }, user: { id: "u-1" } });
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }); // the marker upsert

    const { verifyStepUp } = await importController();
    await verifyStepUp(mockReq, mockRes, mockNext);

    expect(mockNext).not.toHaveBeenCalled();
    expect(mockRes.json).toHaveBeenCalledWith({ success: true });

    const [sql, params] = mockQuery.mock.calls[0] as [string, [number, string, Date]];
    expect(sql).toContain("INSERT INTO admin_step_ups");
    expect(sql).toContain("ON CONFLICT (session_id)");
    // The CURRENT better-auth session id from the bearer is what gets bound.
    expect(params[0]).toBe(1);
    expect(params[1]).toBe("sess-1");
    expect(params[2]).toBeInstanceOf(Date);
  });

  it("verifyStepUp rejects an OTP minted for a DIFFERENT account (403 admin_step_up_account_mismatch)", async () => {
    mockReq.body = { stepUpId: "step-up-1", code: "654321" };
    mockVerifyLoginStepUp.mockResolvedValueOnce(99); // OTP belongs to user 99

    const { verifyStepUp } = await importController();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("admin_step_up_account_mismatch");
    // No session resolution, no marker minted.
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("verifyStepUp rejects a second use of the same OTP (reused service → 404 step_up_not_found)", async () => {
    mockReq.body = { stepUpId: "step-up-1", code: "654321" };
    // The reused verifyLoginStepUp CONSUMES the row on first success, so a
    // replay finds no active row and throws step_up_not_found — propagated.
    mockVerifyLoginStepUp.mockRejectedValueOnce(
      createHttpError(404, "No pending step-up verification found", {
        code: "step_up_not_found",
      })
    );

    const { verifyStepUp } = await importController();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe("step_up_not_found");
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockRes.json).not.toHaveBeenCalled();
  });

  it("verifyStepUp 400 when body is missing stepUpId/code", async () => {
    mockReq.body = {};

    const { verifyStepUp } = await importController();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(mockVerifyLoginStepUp).not.toHaveBeenCalled();
  });

  it("verifyStepUp 401 when the bearer does not resolve to a session", async () => {
    mockReq.body = { stepUpId: "step-up-1", code: "654321" };
    mockVerifyLoginStepUp.mockResolvedValueOnce(1);
    mockGetSession.mockResolvedValueOnce(null); // expired/no session

    const { verifyStepUp } = await importController();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    // No marker minted without a session to bind to.
    expect(mockQuery).not.toHaveBeenCalled();
  });
});