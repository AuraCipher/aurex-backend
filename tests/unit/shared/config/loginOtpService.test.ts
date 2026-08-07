import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "crypto";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const { mockConfig } = vi.hoisted(() => ({
  mockConfig: {
    otp_resend_cooldown_seconds: 60,
    step_up_ttl_minutes: 10,
    otp_max_attempts: 5,
    step_up_lifetime_max_attempts: 20,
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
    // Lifetime budget for the whole lineage (FIX A): attempts is never reset on
    // resend, so all wrong guesses across a single step_up_id cap at 20.
    max_attempts: 20,
    expires_at: new Date(Date.now() + 600_000), // future
    consumed_at: null,
    // Outside the 60s resend cooldown by default so resend/re-issue flows pass.
    created_at: new Date(Date.now() - 120_000),
    email: "test@example.com",
    // NULL means "not bound to a device" (legacy / unbounded rows) so it never
    // triggers the Part A-1 mismatch guard by default.
    device_fingerprint: null,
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
    const issued = await issueLoginStepUp(1, "fp-issuance");

    expect(issued.code).toBe("123456");
    expect(issued.expiresIn).toBe(600);
    expect(issued.stepUpId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO login_otps"),
      // max_attempts is now the LINEAGE lifetime budget (20), not otp_max_attempts.
      expect.arrayContaining([expect.any(String), 1, CODE_HASH, 20])
    );
  });

  it("refuses to issue within the resend cooldown (otp_resend_cooldown)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 }) // opportunistic DELETE of expired rows
      .mockResolvedValueOnce({ rows: [{ created_at: new Date() }] });

    const { issueLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(issueLoginStepUp(1, "fp-issuance")).rejects.toMatchObject({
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
    const ownerId = await verifyLoginStepUp(STEP_UP_ID, "123456", "fp-presented");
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
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456", "fp-presented")).rejects.toMatchObject({
      statusCode: 404,
      code: "step_up_not_found",
    });
  });

  it("exhausted lineage is consumed and rejected upfront (step_up_exhausted)", async () => {
    // SELECT (attempts already at the lifetime cap) + consume UPDATE.
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow({ attempts: 20, max_attempts: 20 })] })
      .mockResolvedValueOnce({ rowCount: 1 });

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456", "fp-presented")).rejects.toMatchObject({
      statusCode: 429,
      code: "step_up_exhausted",
    });
    // The exhausted lineage is BURNED (consumed_at) so the client must restart
    // the login over rather than keep polling a dead step_up_id.
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET consumed_at = now()"),
      [otpRow({ attempts: 20, max_attempts: 20 }).id]
    );
  });

  it("rejects an expired step-up (otp_expired)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [otpRow({ expires_at: new Date(Date.now() - 10_000) })] });

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(verifyLoginStepUp(STEP_UP_ID, "123456", "fp-presented")).rejects.toMatchObject({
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
    await expect(verifyLoginStepUp(STEP_UP_ID, "999999", "fp-presented")).rejects.toMatchObject({
      statusCode: 400,
      code: "otp_invalid",
    });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET attempts"),
      [1, otpRow().id]
    );
  });

  it("rejects a code presented from a DIFFERENT device (step_up_device_mismatch) WITHOUT consuming or spending an attempt", async () => {
    // The code was minted for fingerprint "issuanceA"; the verify request
    // presents "wrongFp". Migration 034 binds the OTP to the issuance device, so
    // this must reject BEFORE any attempts-budget or consume logic runs.
    mockQuery.mockResolvedValueOnce({ rows: [otpRow({ device_fingerprint: "issuanceA" })] }); // SELECT

    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(
      verifyLoginStepUp(STEP_UP_ID, "123456", "wrongFp")
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "step_up_device_mismatch",
    });
    // Only the SELECT ran — NO attempts UPDATE, NO consume UPDATE. The row stays
    // fully intact so the legitimate (issuance) device can still verify it.
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[0][0]).toContain("FROM login_otps");
    expect(mockQuery.mock.calls[0][0]).not.toContain("UPDATE login_otps");
  });

  it("accepts the code when the presented fingerprint MATCHES the issuance device", async () => {
    // Same-fingerprint verify -> passes the mismatch guard and consumes the row,
    // returning the owner's user_id as usual.
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow({ device_fingerprint: "issuanceA" })] }) // SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // atomic consume
    const { verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    const ownerId = await verifyLoginStepUp(STEP_UP_ID, "123456", "issuanceA");
    expect(ownerId).toBe(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("consumed_at = now()"),
      [otpRow().id]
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

  it("accumulates attempts ACROSS resends (never reset) — the 20th wrong guess exhausts + consumes the lineage", async () => {
    // A single login lineage at attempts=19/20: one resend, then one final wrong
    // guess that pushes the lifetime budget over the cap.
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow({ attempts: 19, max_attempts: 20 })] }) // resend SELECT
      .mockResolvedValueOnce({ rowCount: 1 }) // resend UPDATE (code reissue)
      .mockResolvedValueOnce({ rows: [otpRow({ attempts: 19, max_attempts: 20 })] }) // verify SELECT
      .mockResolvedValueOnce({ rowCount: 1 }) // verify attempts UPDATE (19 -> 20)
      .mockResolvedValueOnce({ rowCount: 1 }); // consume UPDATE (exhausted)

    const { resendLoginStepUp, verifyLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    const resent = await resendLoginStepUp(STEP_UP_ID);
    expect(resent.code).toBe("123456");

    // FIX A: a resend must refresh created_at (cooldown slide) but must NOT reset
    // `attempts` — the lifetime budget accumulates across every reissued code.
    const resendUpdate = mockQuery.mock.calls[1][0] as string;
    expect(resendUpdate).toContain("created_at = now()");
    expect(resendUpdate).not.toContain("attempts =");

    // The 20th wrong guess (19 -> 20 >= max) consumes the row + rejects.
    await expect(verifyLoginStepUp(STEP_UP_ID, "999999", "fp-presented")).rejects.toMatchObject({
      statusCode: 429,
      code: "step_up_exhausted",
    });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET consumed_at = now()"),
      expect.anything()
    );
  });

  it("REJECTS a further resend once the lineage is already exhausted (step_up_exhausted)", async () => {
    // attempts is already at the lifetime cap -> exhausted check fires BEFORE the
    // cooldown, consuming the row so the lineage cannot be resurrected.
    mockQuery
      .mockResolvedValueOnce({ rows: [otpRow({ attempts: 20, max_attempts: 20 })] }) // resend SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // consume UPDATE

    const { resendLoginStepUp } = await import(
      "../../../../src/shared/config/loginOtpService"
    );
    await expect(resendLoginStepUp(STEP_UP_ID)).rejects.toMatchObject({
      statusCode: 429,
      code: "step_up_exhausted",
    });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE login_otps SET consumed_at = now()"),
      expect.anything()
    );
  });
});