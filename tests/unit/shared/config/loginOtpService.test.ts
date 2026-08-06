import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "crypto";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const { mockConfig } = vi.hoisted(() => ({
  mockConfig: {
    otp_resend_cooldown_seconds: 60,
    step_up_ttl_minutes: 10,
    otp_max_attempts: 5,
  },
}));

vi.mock("../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("../../../../src/shared/config/config", () => ({ config: mockConfig }));
vi.mock("../../../../src/shared/config/otpService", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../../src/shared/config/otpService")
  >();
  return { ...actual, generateOtp: () => "123456" };
});

const CODE_HASH = createHash("sha256").update("123456").digest("hex");
const STEP_UP_ID = "11111111-2222-3333-4444-555555555555";

function otpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    user_id: 1,
    step_up_id: STEP_UP_ID,
    code_hash: CODE_HASH,
    attempts: 0,
    max_attempts: 5,
    expires_at: new Date(Date.now() + 600_000), // future
    consumed_at: null,
    // Outside the 60s resend cooldown by default so resend/re-issue flows pass.
    created_at: new Date(Date.now() - 120_000),
    email: "test@example.com",
    ...overrides,
  };
}

describe("shared/config/loginOtpService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("issues a login step-up row and returns stepUpId + raw code + TTL", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 }) // opportunistic DELETE of expired rows
      .mockResolvedValueOnce({ rows: [] }) // active-cooldown check
      .mockResolvedValueOnce({ rowCount: 1 }); // INSERT

    const { issueLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    const issued = await issueLoginStepUp(1);

    expect(issued.code).toBe("123456");
    expect(issued.expiresIn).toBe(600);
    expect(issued.stepUpId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO login_otps"),
      expect.arrayContaining([expect.any(String), 1, CODE_HASH, 5])
    );
  });

  it("refuses to issue within the resend cooldown (otp_resend_cooldown)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 }) // opportunistic DELETE of expired rows
      .mockResolvedValueOnce({ rows: [{ created_at: new Date() }] });

    const { issueLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(issueLoginStepUp(1)).rejects.toMatchObject({
      statusCode: 429,
      code: "otp_resend_cooldown",
    });
  });

  it("verifyLoginStepUp consumes the OTP atomically and returns its OWNER's user_id", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow()] }) // SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // atomic consume (RETURNING id)

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    // F1 regression: the verified OTP reports which BEATED account it belongs to.
    const ownerId = await verifyLoginStepUp(STEP_UP_ID, "123456");
    expect(ownerId).toBe(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("consumed_at = now()"),
      [otpRow().id]
    );
    // single-use is enforced atomically (only an unconsumed row may flip).
    expect(mockQuery.mock.calls[1][0]).toContain("AND consumed_at IS NULL");
  });

  it("rejects a missing step (step_up_not_found)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456")).rejects.toMatchObject({
      statusCode: 404,
      code: "step_up_not_found",
    });
  });

  it("rejects an exhausted step-up (otp_attempts_exhausted)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [otpRow({ attempts: 5, max_attempts: 5 })] });

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456")).rejects.toMatchObject({
      statusCode: 429,
      code: "otp_attempts_exhausted",
    });
  });

  it("rejects an expired step-up (otp_expired)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [otpRow({ expires_at: new Date(Date.now() - 10_000) })] });

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456")).rejects.toMatchObject({
      statusCode: 400,
      code: "otp_expired",
    });
  });

  it("rejects a wrong code and increments attempts (otp_invalid)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow()] }) // SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE attempts

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "999999")).rejects.toMatchObject({
      statusCode: 400,
      code: "otp_invalid",
    });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET attempts"),
      [1, otpRow().id]
    );
  });

  it("resendLoginStepUp re-issues the code and returns the account email", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow()] }) // SELECT joined users
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE code_hash

    const { resendLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    const resent = await resendLoginStepUp(STEP_UP_ID);
    expect(resent.code).toBe("123456");
    expect(resent.email).toBe("test@example.com");
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET code_hash"),
      expect.anything()
    );
    // A1 regression: resend must refresh created_at so the 60s cooldown slides —
    // otherwise resends become an unlimited brute-force oracle.
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("created_at = now()"),
      expect.anything()
    );
  });

  it("resendLoginStepUp refuses during the cooldown window", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [otpRow({ created_at: new Date() })] });

    const { resendLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(resendLoginStepUp(STEP_UP_ID)).rejects.toMatchObject({
      statusCode: 429,
      code: "otp_resend_cooldown",
    });
  });
});