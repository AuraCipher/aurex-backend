import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const { mockCompare } = createBcryptModule();
const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockSignInEmail = vi.fn();
const mockPair = vi.fn();
const mockSendOtp = vi.fn();
const mockSendNotificationEmail = vi.fn();
const mockIssueLoginStepUp = vi.fn();
const mockFindTrustedDevice = vi.fn();
const mockUpsertTrustedDevice = vi.fn();
const mockFindTravelReference = vi.fn();
const mockIssueLoginAlert = vi.fn();
const mockLinkSessionToDevice = vi.fn();
const mockComputeFingerprint = vi.fn();
const mockClientIp = vi.fn();
const mockLookupGeo = vi.fn();
const mockIsImpossibleTravel = vi.fn();
const mockCheckVpnIp = vi.fn();
const mockVerifyTurnstile = vi.fn();
const mockLogRiskEvent = vi.fn();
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
vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    trust_proxy: false,
    login_device_memory_enabled: true,
    backend_public_base_url: "http://localhost:9000",
    captcha_enabled: false,
    captcha_fail_open: false,
    turnstile_secret_key: undefined,
    device_registration_cap: 3,
  },
}));
vi.mock("../../../../../src/shared/config/emailService", () => ({
  sendOtp: mockSendOtp,
  sendNotificationEmail: mockSendNotificationEmail,
}));
vi.mock("../../../../../src/shared/config/loginOtpService", () => ({
  issueLoginStepUp: mockIssueLoginStepUp,
  verifyLoginStepUp: vi.fn(),
  resendLoginStepUp: vi.fn(),
}));
vi.mock("../../../../../src/shared/device/trustedDeviceService", () => ({
  findTrustedDevice: mockFindTrustedDevice,
  upsertTrustedDevice: mockUpsertTrustedDevice,
  findTravelReference: mockFindTravelReference,
  issueLoginAlert: mockIssueLoginAlert,
  linkSessionToDevice: mockLinkSessionToDevice,
  listDevices: vi.fn(),
  revokeDevice: vi.fn(),
  getAlertToken: vi.fn(),
  consumeAlertToken: vi.fn(),
}));
vi.mock("../../../../../src/shared/device/deviceFingerprint", () => ({
  computeDeviceFingerprint: mockComputeFingerprint,
  FINGERPRINT_HEADER_KEYS: [],
  NO_SIGNAL_FINGERPRINT: "no-signal",
}));
vi.mock("../../../../../src/shared/device/requestIp", () => ({
  clientIp: mockClientIp,
}));
vi.mock("../../../../../src/shared/device/impossibleTravel", () => ({
  isImpossibleTravel: mockIsImpossibleTravel,
  haversineKm: vi.fn(() => 0),
}));
vi.mock("../../../../../src/modules/auth/microservices", () => ({
  geoip: { lookup: mockLookupGeo },
  captcha: { verify: mockVerifyTurnstile },
  vpnDetector: { detect: mockCheckVpnIp },
  breachCheck: { isBreached: vi.fn() },
}));
vi.mock("../../../../../src/shared/auth/riskScore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../src/shared/auth/riskScore")>();
  return {
    ...actual,
    logRiskEvent: mockLogRiskEvent,
  };
});
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

function pairedUser(overrides: Record<string, unknown> = {}): any {
  const user = createSampleUser(overrides as any);
  // better_auth_user_id is not on the fixture type, attach for these tests.
  (user as any).better_auth_user_id = "paired-id";
  return user;
}

const TRUSTED_DEVICE = {
  id: 5,
  user_id: 1,
  device_fingerprint: "fp-abc",
  first_seen_at: new Date("2026-01-01"),
  last_seen_at: new Date("2026-01-02"),
  last_ip: "1.1.1.1",
  last_asn: null,
  last_city: "Islamabad",
  last_country: "PK",
  last_lat: 33.69,
  last_lon: 73.05,
  trust_status: "trusted",
  is_current: true,
};

const UNKNOWN_GEO = { lat: null, lon: null, city: null, country: null, asn: null };

describe("modules/auth/v1/loginController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: { identifier: "test@example.com", password: "correctpassword" } });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();

    // Device-layer defaults so the "known trusted device" happy path proceeds to
    // mintSession by default; individual tests override per scenario.
    mockComputeFingerprint.mockReturnValue("fp-abc");
    mockClientIp.mockReturnValue("127.0.0.1");
    mockLookupGeo.mockResolvedValue(UNKNOWN_GEO);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);
    mockUpsertTrustedDevice.mockResolvedValue(undefined);
    mockFindTravelReference.mockResolvedValue(null);
    mockIssueLoginStepUp.mockResolvedValue({
      stepUpId: "11111111-2222-3333-4444-555555555555",
      code: "123456",
      expiresIn: 600,
    });
    mockIssueLoginAlert.mockResolvedValue("raw-alert-token");
    mockLinkSessionToDevice.mockResolvedValue(undefined);
    mockSendOtp.mockResolvedValue(undefined);
    mockSendNotificationEmail.mockResolvedValue(undefined);
    mockSignInEmail.mockResolvedValue({ token: "better-auth-token", user: {} });
    mockCheckVpnIp.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    mockVerifyTurnstile.mockResolvedValue({ success: true, errorCode: null });
    mockLogRiskEvent.mockResolvedValue(undefined);
  });

  const importController = async () =>
    (await import("../../../../../src/modules/auth/v1/loginController")).loginUser;

  it("returns 200 with token and user data for valid credentials", async () => {
    const sampleUser = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [sampleUser] });
    mockCompare.mockResolvedValueOnce(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        token: "better-auth-token",
        user: expect.objectContaining({ id: sampleUser.id, email: sampleUser.email }),
      })
    );
    expect(mockSignInEmail).toHaveBeenCalled();
  });

  it("calls next(401) for non-existent user", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("calls next(401) for wrong password", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(false);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalled();
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
  });

  it("equalizes timing: no-user and wrong-password each run EXACTLY ONE bcrypt.compare (dummy vs real hash)", async () => {
    // Must match the module constant in loginController.ts (FIX 2: the cost-12
    // dummy hash the no-user path burns against to close the timing oracle).
    const DUMMY_BCRYPT_HASH =
      "$2b$12$YE2kmb4rITpo84YooAGEruZDqLyhd3bJCSIjbGTqXsVBEuJScPUdO";

    // (a) no-user: still a real bcrypt.compare against the DUMMY hash, then 401.
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const loginUserA = await importController();
    await loginUserA(mockReq, mockRes, mockNext);
    const noUserError = mockNext.mock.calls[0][0];
    expect(noUserError.statusCode).toBe(401);
    expect(mockCompare).toHaveBeenCalledTimes(1);
    expect(mockCompare).toHaveBeenCalledWith("correctpassword", DUMMY_BCRYPT_HASH);

    // (b) wrong-password: one compare against the REAL stored hash, then 401.
    mockNext.mockClear();
    mockCompare.mockClear();
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(false);
    const loginUserB = await importController();
    await loginUserB(mockReq, mockRes, mockNext);
    const wrongError = mockNext.mock.calls[0][0];
    expect(wrongError.statusCode).toBe(401);
    expect(mockCompare).toHaveBeenCalledTimes(1);
    expect(mockCompare.mock.calls[0][1]).not.toBe(DUMMY_BCRYPT_HASH);

    // Both burned a compare call => the caller sees the SAME work (and thus the
    // same latency profile) whether the identifier exists or not.
    expect(noUserError.statusCode).toBe(wrongError.statusCode);
  });

  it("sets first_login_completed on first login", async () => {
    const user = pairedUser({ first_login_completed: false });
    mockQuery
      .mockResolvedValueOnce({ rows: [user] })
      .mockResolvedValueOnce({ rows: [] });
    mockCompare.mockResolvedValueOnce(true);

    const loginUser = await importController();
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

    const loginUser = await importController();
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

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("Invalid email, username, or password");
  });

  it("queries by email OR case-insensitive username", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("WHERE email = $1 OR LOWER(username) = LOWER($1)"),
      ["test@example.com"]
    );
  });

  it("calls next(error) on DB query failure", async () => {
    const dbError = new Error("DB error");
    mockQuery.mockRejectedValueOnce(dbError);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(dbError);
  });

  // ── device/location memory decision tree ─────────────────────────────────

  it("new device (no trusted row) + unknown geo → 202 step-up, NO session minted", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(null);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(202);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        login_step_up_required: true,
        stepUpId: "11111111-2222-3333-4444-555555555555",
      })
    );
    // critical: no session
    expect(mockSignInEmail).not.toHaveBeenCalled();
    // step-up OTP + alert email both fired
    expect(mockIssueLoginStepUp).toHaveBeenCalledWith(user.id, "fp-abc");
    expect(mockSendOtp).toHaveBeenCalledWith(user.email, "123456");
    expect(mockSendNotificationEmail).toHaveBeenCalled();
    expect(mockIssueLoginAlert).toHaveBeenCalled();
  });

  it("known trusted device → signInEmail called (trusted silent pass)", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockSignInEmail).toHaveBeenCalled();
    expect(mockUpsertTrustedDevice).toHaveBeenCalled();
    expect(mockIssueLoginStepUp).not.toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(200);
    // M4: the minted session is linked to this device via the RAW session token
    // (no data.session in the mock signInEmail response, so token is the key).
    expect(mockLinkSessionToDevice).toHaveBeenCalledWith(
      1,
      "fp-abc",
      "127.0.0.1",
      expect.any(Object),
      "better-auth-token"
    );
  });

  it("revoked device → treated as UNKNOWN → 202 step-up required, NO session", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue({ ...TRUSTED_DEVICE, trust_status: "revoked" });

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    // Spec: revoking forces the device through unknown-device step-up again.
    expect(mockRes.status).toHaveBeenCalledWith(202);
    expect(mockIssueLoginStepUp).toHaveBeenCalled();
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("forced_password_reset user → next(403) account_locked, NO session", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser({ forced_password_reset: true })] });
    mockCompare.mockResolvedValueOnce(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("account_locked");
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("impossible travel → writes forced_password_reset flag, 403, NO session", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [pairedUser()] }) // user SELECT
      .mockResolvedValueOnce({ rowCount: 1 }); // forced flag UPDATE
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(null);
    mockLookupGeo.mockResolvedValue({ lat: 40.7, lon: -74.0, city: "New York", country: "US", asn: null });
    mockFindTravelReference.mockResolvedValue({
      lastLat: 33.69,
      lastLon: 73.05,
      lastSeenAt: new Date(Date.now() - 60_000),
    });
    mockIsImpossibleTravel.mockReturnValue(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    // the account is locked in the same step
    expect(mockQuery).toHaveBeenCalledWith(
      "UPDATE users SET forced_password_reset = TRUE WHERE id = $1",
      [1]
    );
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("impossible_travel");
    expect(mockSignInEmail).not.toHaveBeenCalled();
    expect(mockIssueLoginStepUp).not.toHaveBeenCalled();
  });

  it("trusted device + new location → still 200 + async notification email", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE); // last_country PK
    mockLookupGeo.mockResolvedValue({ lat: 52.52, lon: 13.4, city: "Berlin", country: "DE", asn: null });
    mockIssueLoginAlert.mockResolvedValue("raw-alert-token");

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockSignInEmail).toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockSendNotificationEmail).toHaveBeenCalled();
  });

  it("a mint-time device→session linkage failure NEVER blocks the 200 (best-effort)", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);
    mockLinkSessionToDevice.mockRejectedValueOnce(new Error("linkage boom"));

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    // The session was still minted and the 200 still flushed.
    expect(mockSignInEmail).toHaveBeenCalled();
    expect(mockLinkSessionToDevice).toHaveBeenCalled();
    expect(mockRes.status).toHaveBeenCalledWith(200);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, token: "better-auth-token" })
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  // ── Phase D ──────────────────────────────────────────────────────────────

  it("pending_review → 403 account_pending_review before evaluateDevice", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [pairedUser({ pending_review: true } as never)],
    });
    mockCompare.mockResolvedValueOnce(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("account_pending_review");
    expect(mockFindTrustedDevice).not.toHaveBeenCalled();
    expect(mockCheckVpnIp).not.toHaveBeenCalled();
  });

  it("impossible_travel block never calls Phase D scoring", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [pairedUser()] })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(null);
    mockLookupGeo.mockResolvedValue({
      lat: 40.7,
      lon: -74.0,
      city: "NYC",
      country: "US",
      asn: null,
    });
    mockFindTravelReference.mockResolvedValue({
      lastLat: 33.69,
      lastLon: 73.05,
      lastSeenAt: new Date(Date.now() - 60_000),
    });
    mockIsImpossibleTravel.mockReturnValue(true);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockNext.mock.calls[0][0].code).toBe("impossible_travel");
    expect(mockCheckVpnIp).not.toHaveBeenCalled();
  });

  it("Medium risk (VPN) + captcha off → step_up without Turnstile", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockCheckVpnIp.mockResolvedValue({ isVpn: true, confidence: 1.0, source: "local-list" });

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(202);
    expect(mockIssueLoginStepUp).toHaveBeenCalled();
    expect(mockVerifyTurnstile).not.toHaveBeenCalled();
  });

  it("High risk → 403 risk_score_blocked", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    // Known device so evaluateDevice returns proceed (no impossible-travel block).
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);
    mockCheckVpnIp.mockResolvedValue({ isVpn: true, confidence: 1.0, source: "local-list" }); // +25
    // New location (country change) +15 → with VPN = 40 medium alone.
    // Force travel_high via haversine on proceed path: +20 → 60 high.
    mockLookupGeo.mockResolvedValue({
      lat: 52.52,
      lon: 13.4,
      city: "Berlin",
      country: "DE",
      asn: null,
    });
    mockIsImpossibleTravel.mockReturnValue(false);
    const { haversineKm } = await import(
      "../../../../../src/shared/device/impossibleTravel"
    );
    // isNewLocation uses >100km; travel_high needs >250 — return 800.
    vi.mocked(haversineKm).mockReturnValue(800);
    // last_seen_at recent → high speed for travel_high
    mockFindTrustedDevice.mockResolvedValue({
      ...TRUSTED_DEVICE,
      last_seen_at: new Date(Date.now() - 60_000),
      last_country: "PK",
    });

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("risk_score_blocked");
    expect(mockLogRiskEvent).toHaveBeenCalled();
    expect(mockIssueLoginStepUp).not.toHaveBeenCalled();
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs login.failure_bad_password with user_id on wrong password", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(false);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "login.failure_bad_password",
        category: "login",
        outcome: "failure",
      })
    );
  });

  it("logs login.failure_account_not_found with userId null", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "login.failure_account_not_found",
        category: "login",
        outcome: "failure",
        metadata: { identifier: "test@example.com" },
      })
    );
  });

  it("logs login.success on trusted-device silent success with device_fingerprint metadata", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: user.id,
        eventType: "login.success",
        category: "login",
        outcome: "success",
        metadata: expect.objectContaining({ device_fingerprint: "fp-abc" }),
      })
    );
  });

  it("logs login.blocked with riskScore/reasons on risk-high", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue({
      ...TRUSTED_DEVICE,
      last_seen_at: new Date(Date.now() - 60_000),
      last_country: "PK",
    });
    mockCheckVpnIp.mockResolvedValue({ isVpn: true, confidence: 1.0, source: "local-list" });
    mockLookupGeo.mockResolvedValue({
      lat: 52.52,
      lon: 13.4,
      city: "Berlin",
      country: "DE",
      asn: null,
    });
    mockIsImpossibleTravel.mockReturnValue(false);
    const { haversineKm } = await import(
      "../../../../../src/shared/device/impossibleTravel"
    );
    vi.mocked(haversineKm).mockReturnValue(800);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "login.blocked",
        category: "login",
        outcome: "blocked",
        metadata: expect.objectContaining({
          riskScore: 60,
          reasons: expect.arrayContaining(["vpn_detected", "travel_high"]),
          vpn_detected: true,
        }),
      })
    );
  });

  it("logs login.step_up_required exactly once per new-device login", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(null);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(202);
    const stepUpLogs = mockLogEvent.mock.calls.filter(
      (call) => call[0].eventType === "login.step_up_required"
    );
    expect(stepUpLogs).toHaveLength(1);
    expect(stepUpLogs[0][0]).toEqual(
      expect.objectContaining({
        userId: 1,
        category: "login",
        outcome: "attempt",
        metadata: expect.objectContaining({ device_fingerprint: "fp-abc" }),
      })
    );
  });

  it("logs login.new_device once with fingerprint metadata on new-device login", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [pairedUser()] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(null);

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(202);
    const newDeviceLogs = mockLogEvent.mock.calls.filter(
      (call) => call[0].eventType === "login.new_device"
    );
    expect(newDeviceLogs).toHaveLength(1);
    expect(newDeviceLogs[0][0]).toEqual(
      expect.objectContaining({
        userId: 1,
        category: "login",
        outcome: "success",
        metadata: expect.objectContaining({ device_fingerprint: "fp-abc" }),
      })
    );
  });

  it("logs login.new_location on trusted-device location change", async () => {
    const user = pairedUser({ first_login_completed: true });
    mockQuery.mockResolvedValueOnce({ rows: [user] });
    mockCompare.mockResolvedValueOnce(true);
    mockFindTrustedDevice.mockResolvedValue(TRUSTED_DEVICE);
    mockLookupGeo.mockResolvedValue({ lat: 52.52, lon: 13.4, city: "Berlin", country: "DE", asn: null });
    mockIssueLoginAlert.mockResolvedValue("raw-alert-token");

    const loginUser = await importController();
    await loginUser(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: user.id,
        eventType: "login.new_location",
        category: "login",
        outcome: "success",
        metadata: expect.objectContaining({
          geoCity: "Berlin",
          geoCountry: "DE",
          device_fingerprint: "fp-abc",
        }),
      })
    );
  });
});
