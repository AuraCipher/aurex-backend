import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockQuery = vi.fn();
const mockIssueLoginStepUp = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));
vi.mock("../../../../../../src/shared/config/loginOtpService", () => ({
  issueLoginStepUp: mockIssueLoginStepUp,
  verifyLoginStepUp: vi.fn(),
  resendLoginStepUp: vi.fn(),
}));

describe("modules/admin/v1/stepUp/AdminStepUpService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("requestAdminStepUp resolves the admin email and reuses issueLoginStepUp", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ email: "admin@test.com" }] });
    mockIssueLoginStepUp.mockResolvedValueOnce({
      stepUpId: "sid-1",
      code: "123456",
      expiresIn: 600,
    });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    const result = await service.requestAdminStepUp(7, "fp-1");

    expect(result).toEqual({
      stepUpId: "sid-1",
      code: "123456",
      expiresIn: 600,
      email: "admin@test.com",
    });
    // NO new OTP mechanism: the reused login step-up service does the minting.
    expect(mockIssueLoginStepUp).toHaveBeenCalledWith(7, "fp-1");
  });

  it("requestAdminStepUp 404 admin_user_not_found for a missing account, never mints an OTP", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    await expect(service.requestAdminStepUp(999, "fp-1")).rejects.toMatchObject({
      statusCode: 404,
      code: "admin_user_not_found",
    });
    expect(mockIssueLoginStepUp).not.toHaveBeenCalled();
  });

  it("recordAdminStepUp upserts the marker with expires_at = now() + ADMIN_STEP_UP_TTL_MINUTES", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    // Knob is read per-call, so stubbing the env is enough (no restart/config reload).
    vi.stubEnv("ADMIN_STEP_UP_TTL_MINUTES", "45");
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    await service.recordAdminStepUp(7, "session-abc");

    const [sql, params] = mockQuery.mock.calls[0] as [string, [number, string, Date]];
    expect(sql).toContain("INSERT INTO admin_step_ups (user_id, session_id, verified_at, expires_at)");
    expect(sql).toContain("ON CONFLICT (session_id)");
    expect(sql).toContain("DO UPDATE SET verified_at = now(), expires_at = EXCLUDED.expires_at");
    expect(params[0]).toBe(7);
    expect(params[1]).toBe("session-abc");
    expect(params[2]).toEqual(new Date("2026-01-01T00:45:00.000Z"));
  });

  it("recordAdminStepUp defaults expires_at to now() + 30 minutes when the knob is unset", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    vi.stubEnv("ADMIN_STEP_UP_TTL_MINUTES", "");
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    await service.recordAdminStepUp(7, "session-abc");

    const [, params] = mockQuery.mock.calls[0] as [string, [number, string, Date]];
    expect(params[2]).toEqual(new Date("2026-01-01T00:30:00.000Z"));
  });

  it("hasActiveAdminStepUp is true for an unexpired marker", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ one: 1 }] });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    await expect(service.hasActiveAdminStepUp("session-ok")).resolves.toBe(true);
    const [sql, params] = mockQuery.mock.calls[0] as [string, [string]];
    expect(sql).toContain("SELECT 1 AS one FROM admin_step_ups");
    expect(sql).toContain("expires_at > now()");
    expect(params).toEqual(["session-ok"]);
  });

  it("hasActiveAdminStepUp is false when no (unexpired) marker row exists", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const service = await import(
      "../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService"
    );
    await expect(service.hasActiveAdminStepUp("session-gone")).resolves.toBe(false);
  });
});