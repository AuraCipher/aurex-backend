import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "crypto";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const { mockCompare } = createBcryptModule();
const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockSignInEmail = vi.fn();
const mockPair = vi.fn();
const mockSendOtp = vi.fn();
const mockComputeFingerprint = vi.fn();
const mockClientIp = vi.fn();
const mockLookupGeo = vi.fn();
const { mockConfig } = vi.hoisted(() => ({
  mockConfig: {
    trust_proxy: false,
    otp_resend_cooldown_seconds: 60,
    step_up_ttl_minutes: 10,
    otp_max_attempts: 5,
    step_up_lifetime_max_attempts: 20,
  },
}));
const mockLogEvent = vi.fn();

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
vi.mock("../../../../../src/shared/config/config", () => ({ config: mockConfig }));
vi.mock("../../../../../src/shared/config/emailService", () => ({
  sendOtp: mockSendOtp,
  sendNotificationEmail: vi.fn(),
}));
vi.mock("../../../../../src/shared/config/otpService", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../../../src/shared/config/otpService")
  >();
  return { ...actual, generateOtp: () => "123456" };
});
vi.mock("../../../../../src/shared/device/deviceFingerprint", () => ({
  computeDeviceFingerprint: mockComputeFingerprint,
}));
vi.mock("../../../../../src/shared/device/requestIp", () => ({
  clientIp: mockClientIp,
}));
vi.mock("../../../../../src/shared/device/geoService", () => ({
  lookupGeo: mockLookupGeo,
}));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

const STEP_UP_ID = "11111111-2222-3333-4444-555555555555";
const CODE_HASH = createHash("sha256").update("123456").digest("hex");

function stepUpRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    step_up_id: STEP_UP_ID,
    user_id: 1,
    code_hash: CODE_HASH,
    attempts: 0,
    // FIX A lifetime budget (attempts never reset across resends of a lineage).
    max_attempts: 20,
    expires_at: new Date(Date.now() + 600_000),
    consumed_at: null,
    created_at: new Date(Date.now() - 120_000),
    // Bound to no device by default so the mismatch guard never fires; the
    // presented fp in these tests ("fp-abc") therefore passes.
    device_fingerprint: null,
    ...overrides,
  };
}

function user(overrides: Record<string, unknown> = {}) {
  const u = createSampleUser({ first_login_completed: true }) as Record<string, unknown>;
  u.better_auth_user_id = "paired-id";
  u.forced_password_reset = false;
  return { ...u, ...overrides };
}

describe("modules/auth/v1/stepUpController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({
      body: {
        stepUpId: STEP_UP_ID,
        code: "123456",
        identifier: "test@example.com",
        password: "correctpassword",
      },
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();

    mockComputeFingerprint.mockReturnValue("fp-abc");
    mockClientIp.mockReturnValue("127.0.0.1");
    mockLookupGeo.mockResolvedValue({ lat: null, lon: null, city: null, country: null, asn: null });
    mockCompare.mockResolvedValue(true);
    mockSignInEmail.mockResolvedValue({ token: "better-auth-token", user: {} });
    mockSendOtp.mockResolvedValue(undefined);
  });

  const importVerify = async () =>
    (await import("../../../../../src/modules/auth/v1/stepUpController")).verifyStepUp;

  it("verifies the OTP, trusts the device (UPSERT) and mints a session", async () => {
    mockReq.body.trustDevice = true; // Prompt-7 contract: explicit trust opt-in
    // login_otps SELECT · consume · user SELECT · trusted_devices UPSERT
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow()] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user()] })
      .mockResolvedValueOnce({ rowCount: 1 });

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, token: "better-auth-token" })
    );
    expect(mockSignInEmail).toHaveBeenCalledWith({
      body: { email: "test@example.com", password: "correctpassword" },
    });
    // the trusted_devices UPSERT SQL went through the pool
    const upsertCall = mockQuery.mock.calls.find((c) => (c[0] as string).includes("INSERT INTO trusted_devices"));
    expect(upsertCall).toBeTruthy();
    expect(upsertCall?.[0]).toContain("ON CONFLICT (user_id, device_fingerprint)");
    expect(upsertCall?.[1]).toEqual([1, "fp-abc", "127.0.0.1", null, null, null, null, null]);
    // the login_otps consume went through the pool
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("consumed_at = now()"),
      [1]
    );
  });

  it("wrong code → 400 otp_invalid and NO session", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow()] }) // SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // attempts UPDATE
    mockReq.body.code = "999999";

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("otp_invalid");
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("exhausted lineage → 429 step_up_exhausted, NO session, lineage consumed", async () => {
    // SELECT (attempts 20/20 >= lifetime budget) + the consume the service issues.
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow({ attempts: 20, max_attempts: 20 })] })
      .mockResolvedValueOnce({ rowCount: 1 }); // consume UPDATE

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(429);
    expect(error.code).toBe("step_up_exhausted");
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("an exhausted lineage never reaches step_up_account_mismatch or a session on repeat verify", async () => {
    // First verify: row already at the cap -> step_up_exhausted + consumed.
    // A repeat request then finds no active row (consumed) -> step_up_not_found,
    // and crucially NEVER signs in / reaches the account-mismatch decision.
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow({ attempts: 20, max_attempts: 20 })] }) // 1st verify SELECT
      .mockResolvedValueOnce({ rowCount: 1 }) // consume UPDATE
      .mockResolvedValueOnce({ rows: [] }) // Prompt-19: rate-limit user_id resolution SELECT
      .mockResolvedValueOnce({ rows: [] }); // 2nd verify SELECT (consumed -> gone)

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);
    const exhausted = mockNext.mock.calls[0][0];
    expect(exhausted.statusCode).toBe(429);
    expect(exhausted.code).toBe("step_up_exhausted");
    expect(mockSignInEmail).not.toHaveBeenCalled();

    mockNext.mockClear();
    await verifyStepUp(mockReq, mockRes, mockNext);
    const repeat = mockNext.mock.calls[0][0];
    expect(repeat.statusCode).toBe(404);
    expect(repeat.code).toBe("step_up_not_found");
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("expired step-up → 400 otp_expired", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [stepUpRow({ expires_at: new Date(Date.now() - 10_000) })] });

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("otp_expired");
  });

  it("locked account → 403 account_locked even after a valid code", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow()] }) // SELECT + consume
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user({ forced_password_reset: true })] }); // user SELECT

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("account_locked");
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("rejects a step-up OTP minted for a DIFFERENT account (step_up_account_mismatch)", async () => {
    // The login_otps row belongs to user 99, but the identifier resolves to user 1.
    // F1 regression: the emailed code is a second factor for ONE account, so an
    // attacker with their own valid step-up must NOT be able to log in as a victim.
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow({ user_id: 99 })] }) // SELECT + consume (user 99)
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user()] }); // user SELECT resolves to id 1

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("step_up_account_mismatch");
    expect(mockSignInEmail).not.toHaveBeenCalled();
    // Never trusts the device or mints a session for the target.
    expect(mockQuery.mock.calls.find((c) => (c[0] as string).includes("INSERT INTO trusted_devices"))).toBeUndefined();
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs device.registered only when trustDevice=true", async () => {
    // trustDevice=true → trusted_devices UPSERT + device.registered logged.
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow()] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user()] })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockReq.body.trustDevice = true;

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "device.registered",
        category: "device",
        outcome: "success",
        metadata: expect.objectContaining({ device_fingerprint: "fp-abc" }),
      })
    );

    // trustDevice absent → no trusted row, no device.registered.
    mockLogEvent.mockClear();
    mockQuery
      .mockReset()
      .mockResolvedValueOnce({ rows: [stepUpRow()] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user()] });
    mockReq.body.trustDevice = undefined;

    await verifyStepUp(mockReq, mockRes, mockNext);
    const registeredLogs = mockLogEvent.mock.calls.filter(
      (call) => call[0].eventType === "device.registered"
    );
    expect(registeredLogs).toHaveLength(0);
  });

  it("logs login.failure_bad_password on re-verify", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow()] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [user()] });
    mockCompare.mockResolvedValueOnce(false);

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "login.failure_bad_password",
        category: "login",
        outcome: "failure",
        metadata: { identifier: "test@example.com" },
      })
    );
  });

  it("logs otp.email_send_attempted on resend with maskedEmail", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ ...stepUpRow(), email: "test@example.com" }],
      })
      .mockResolvedValueOnce({ rowCount: 1 }); // resend UPDATE

    const { resendStepUp } = await import(
      "../../../../../src/modules/auth/v1/stepUpController"
    );
    await resendStepUp(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith({
      success: true,
      message: "Verification code sent",
    });
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "otp.email_send_attempted",
        category: "otp",
        outcome: "attempt",
        metadata: { maskedEmail: "te**@example.com" },
      })
    );
  });

  it("logs login.rate_limited on step_up_exhausted", async () => {
    // Exhausted lineage → consume + step_up_exhausted, then the catch block
    // resolves the user_id via an indexed users SELECT.
    mockQuery
      .mockResolvedValueOnce({ rows: [stepUpRow({ attempts: 20, max_attempts: 20 })] })
      .mockResolvedValueOnce({ rowCount: 1 }) // consume UPDATE
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }); // rate-limit user_id resolution

    const verifyStepUp = await importVerify();
    await verifyStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(429);
    expect(error.code).toBe("step_up_exhausted");
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "login.rate_limited",
        category: "login",
        outcome: "blocked",
      })
    );
  });
});