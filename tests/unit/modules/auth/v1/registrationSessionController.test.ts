import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockHashPassword = vi.fn();
const mockSendEmail = vi.fn();
const mockSendSms = vi.fn();
const mockIssueOtp = vi.fn();
const mockVerifyOtp = vi.fn();
const mockPair = vi.fn();
const mockLogEvent = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    registration_session_ttl_minutes: 45,
    otp_ttl_minutes: 10,
    otp_max_attempts: 5,
    otp_resend_cooldown_seconds: 60,
    sms_delivery_mode: "console",
    device_registration_cap: 3,
  },
}));
vi.mock("../../../../../src/shared/auth/password", () => ({
  hashPassword: mockHashPassword,
}));
vi.mock("../../../../../src/shared/auth/pairBetterAuthUser", () => ({
  pairBetterAuthUser: mockPair,
}));
vi.mock("../../../../../src/shared/config/emailService", () => ({
  sendOtp: mockSendEmail,
}));
vi.mock("../../../../../src/shared/config/smsService", () => ({
  sendSms: mockSendSms,
}));
vi.mock("../../../../../src/shared/config/registrationOtpService", () => ({
  issueSessionOtp: mockIssueOtp,
  verifySessionOtp: mockVerifyOtp,
}));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

const SESSION_ID = "a".repeat(48);

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    email: "john@example.com",
    email_verified: true,
    username: "johndoe",
    first_name: "John",
    last_name: "Doe",
    date_of_birth: new Date("2000-01-01T00:00:00Z"),
    password_hash: "$2a$12$hash",
    phone_number: "+923001234567",
    phone_verified: true,
    accepted_terms: true,
    terms_accepted_at: new Date("2026-08-04T00:00:00Z"),
    current_step: 7,
    status: "active",
    expires_at: new Date("2099-01-01T00:00:00Z"),
    device_fingerprint: null,
    registration_ip: null,
    ...overrides,
  };
}

const mockRes = () => createMockRes();
const mockNext = () => createMockNext();

describe("modules/auth/v1/registrationSessionController", () => {
  function req(body: Record<string, unknown>) {
    return createMockReq({ body });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockIssueOtp.mockResolvedValue("123456");
    mockVerifyOtp.mockResolvedValue(undefined);
    mockHashPassword.mockResolvedValue("$2a$12$hash");
    mockSendEmail.mockResolvedValue(undefined);
    mockSendSms.mockResolvedValue(undefined);
    mockPair.mockResolvedValue("pair-uuid");
  });

  it("step 1 (start) creates a session, issues + sends the email OTP, returns the session id", async () => {
    // createRegistrationSession: DELETE (cleanup), SELECT email, SELECT active, INSERT
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rowCount: 1 });

    const { startRegistration } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await startRegistration(req({ email: "john@example.com" }), mres, mnext);

    expect(mockIssueOtp).toHaveBeenCalledWith(expect.any(String), "email", "john@example.com");
    expect(mockSendEmail).toHaveBeenCalledWith("john@example.com", "123456");
    expect(mres.status).toHaveBeenCalledWith(201);
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({ current_step: 2, registration_session_id: expect.any(String) }),
      })
    );
  });

  it("step 1 rejects an email that already has an account (email_taken)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 }) // lazy cleanup
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }); // SELECT users -> taken

    const { startRegistration } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await startRegistration(req({ email: "taken@example.com" }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("email_taken");
    expect(mockIssueOtp).not.toHaveBeenCalled();
  });

  it("step 1 rejects resuming an email with an active registration (registration_in_progress)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: "existing-session" }] });

    const { startRegistration } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await startRegistration(req({ email: "pending@example.com" }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("registration_in_progress");
  });

  it("step 2 (verify-email) verifies the OTP and advances to step 3", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ email_verified: false, current_step: 2 })] })
      .mockResolvedValueOnce({ rowCount: 1 }) // advance to 3
      .mockResolvedValueOnce({ rowCount: 1 }); // mark email verified

    const { verifyEmailStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await verifyEmailStep(req({ registration_session_id: SESSION_ID, code: "123456" }), mres, mnext);

    expect(mockVerifyOtp).toHaveBeenCalledWith(SESSION_ID, "email", "john@example.com", "123456");
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 3 }) })
    );
  });

  it("step 2 rejects a session that skipped to a later step (step_out_of_order)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [sessionRow({ current_step: 4 })] });

    const { verifyEmailStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await verifyEmailStep(req({ registration_session_id: SESSION_ID, code: "123456" }), mockRes(), mnext);

    expect(mockVerifyOtp).not.toHaveBeenCalled();
    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("step_out_of_order");
  });

  it("step 2 rejects an expired session (registration_session_expired)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [sessionRow({ current_step: 2, expires_at: new Date("2020-01-01T00:00:00Z") })],
    });

    const { verifyEmailStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await verifyEmailStep(req({ registration_session_id: SESSION_ID, code: "123456" }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("registration_session_expired");
  });

  it("step 3 (profile) checks username uniqueness and advances to step 4", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 3 })] })
      .mockResolvedValueOnce({ rows: [] }) // username not taken in users
      .mockResolvedValueOnce({ rows: [] }) // no pending session with it
      .mockResolvedValueOnce({ rowCount: 1 }) // advance
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE profile

    const { profileStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await profileStep(
      req({
        registration_session_id: SESSION_ID,
        first_name: "John",
        last_name: "Doe",
        username: "johndoe",
        date_of_birth: "2000-01-01",
      }),
      mres,
      mnext
    );

    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 4 }) })
    );
  });

  it("step 3 rejects an already-taken username (username_taken)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 3 })] })
      .mockResolvedValueOnce({ rows: [{ id: 9 }] }); // users.username taken

    const { profileStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await profileStep(
      req({
        registration_session_id: SESSION_ID,
        first_name: "John",
        last_name: "Doe",
        username: "johndoe",
        date_of_birth: "2000-01-01",
      }),
      mockRes(),
      mnext
    );

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("username_taken");
  });

  it("step 4 (password) stores only the bcrypt hash and advances to step 5", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 4 })] })
      .mockResolvedValueOnce({ rowCount: 1 }) // advance
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE password_hash

    const { passwordStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await passwordStep(
      req({ registration_session_id: SESSION_ID, password: "Str0ng!Pass", confirmPassword: "Str0ng!Pass" }),
      mres,
      mnext
    );

    expect(mockHashPassword).toHaveBeenCalledWith("Str0ng!Pass");
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 5 }) })
    );
  });

  it("step 5 (phone) checks duplicates, sends the phone OTP, and stays at step 5 until verified", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 5, phone_number: null })] })
      .mockResolvedValueOnce({ rows: [] }) // duplicate-phone check
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE phone_number

    const { phoneStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await phoneStep(req({ registration_session_id: SESSION_ID, phone_number: "+92 300 1234567" }), mres, mnext);

    expect(mockIssueOtp).toHaveBeenCalledWith(SESSION_ID, "phone", "+923001234567");
    expect(mockSendSms).toHaveBeenCalledWith("+923001234567", "123456");
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 5, phone_verified: false }) })
    );
  });

  it("step 5 rejects a phone already on a verified account (phone_taken)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 5, phone_number: null })] })
      .mockResolvedValueOnce({ rows: [{ id: 3 }] }); // duplicate phone

    const { phoneStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await phoneStep(
      req({ registration_session_id: SESSION_ID, phone_number: "+923001234567" }),
      mockRes(),
      mnext
    );

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("phone_taken");
    expect(mockSendSms).not.toHaveBeenCalled();
  });

  it("step 5b (verify-phone) marks the phone verified and advances to step 6", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 5, phone_verified: false })] })
      .mockResolvedValueOnce({ rowCount: 1 }) // advance to 6
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE phone_verified

    const { verifyPhoneStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await verifyPhoneStep(req({ registration_session_id: SESSION_ID, code: "123456" }), mres, mnext);

    expect(mockVerifyOtp).toHaveBeenCalledWith(SESSION_ID, "phone", "+923001234567", "123456");
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 6, phone_verified: true }) })
    );
  });

  it("step 6 (consent) records consent and advances to step 7", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 6 })] })
      .mockResolvedValueOnce({ rowCount: 1 }) // advance to 7
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE consent

    const { consentStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await consentStep(req({ registration_session_id: SESSION_ID, accepted_terms: true }), mres, mnext);

    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ current_step: 7 }) })
    );
  });

  it("step 6 rejects when consent is not accepted (terms_not_accepted)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [sessionRow({ current_step: 6 })] });

    const { consentStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await consentStep(req({ registration_session_id: SESSION_ID, accepted_terms: false }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("terms_not_accepted");
  });

  it("step 7 (finalize) creates the user + pairing in one transaction and returns 201", async () => {
    const clientQuery = vi.fn();
    const client = { query: clientQuery, release: vi.fn() };
    mockConnect.mockResolvedValue(client);

    clientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rowCount: 1 }) // status flip (once-only)
      .mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            username: "johndoe",
            email: "john@example.com",
            created_at: new Date("2026-08-04T00:00:00Z"),
          },
        ],
      }) // INSERT users
      .mockResolvedValueOnce({ rowCount: 1 }) // UPDATE registration_fingerprint
      .mockResolvedValueOnce({ rowCount: 1 }) // DELETE session
      .mockResolvedValueOnce({}); // COMMIT

    // getActiveSession (pool.query) before the transaction
    mockQuery.mockResolvedValueOnce({ rows: [sessionRow({ current_step: 7 })] });

    const { finalizeStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await finalizeStep(req({ registration_session_id: SESSION_ID }), mres, mnext);

    expect(mockPair).toHaveBeenCalledWith(expect.anything(), {
      userId: 7,
      email: "john@example.com",
      passwordHash: "$2a$12$hash",
      name: "John Doe",
    });
    expect(mres.status).toHaveBeenCalledWith(201);
    expect(mres.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        data: expect.objectContaining({
          id: 7,
          isVerified: true,
          pending_review: false,
        }),
      })
    );
  });

  it("step 7 once-only: a session that is gone already rejects cleanly", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // getActiveSession finds nothing

    const { finalizeStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await finalizeStep(req({ registration_session_id: SESSION_ID }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("registration_session_not_found");
  });

  it("step 7 maps phone unique-violation to phone_taken (409)", async () => {
    const clientQuery = vi.fn();
    const client = { query: clientQuery, release: vi.fn() };
    mockConnect.mockResolvedValue(client);

    // Simulate a 23505 unique violation on users_phone_number_verified_unique
    const pgError = new Error("duplicate key value violates unique constraint") as Error & {
      code: string;
      constraint: string;
    };
    pgError.code = "23505";
    pgError.constraint = "users_phone_number_verified_unique";

    clientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rowCount: 1 }) // status flip
      .mockRejectedValueOnce(pgError); // INSERT users throws unique violation

    // getActiveSession (pool.query) before the transaction
    mockQuery.mockResolvedValueOnce({ rows: [sessionRow({ current_step: 7 })] });

    const { finalizeStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await finalizeStep(req({ registration_session_id: SESSION_ID }), mockRes(), mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe("phone_taken");
    expect(error.message).toBe("That phone number is already in use");
  });

  it("getRegistrationStatus returns resumability state WITHOUT the email (L2 privacy trim)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [sessionRow()] });

    const { getRegistrationStatus } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await getRegistrationStatus(
      createMockReq({ query: { registration_session_id: SESSION_ID } }),
      mres,
      mnext
    );

    const payload = mres.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    // The session id alone must not disclose the registration email to anyone
    // who holds (or leaks) it — the client already submitted the email at step 1.
    expect(payload.data).toEqual({
      registration_session_id: SESSION_ID,
      email_verified: true,
      phone_verified: true,
      current_step: 7,
      expires_at: new Date("2099-01-01T00:00:00Z"),
    });
    expect("email" in payload.data).toBe(false);
    expect(mnext).not.toHaveBeenCalled();
  });

  it("getRegistrationStatus → 400 registration_session_not_found when the id is missing", async () => {
    const { getRegistrationStatus } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await getRegistrationStatus(createMockReq({ query: {} }), mres, mnext);

    const error = mnext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("registration_session_not_found");
    expect(mres.json).not.toHaveBeenCalled();
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs registration.started and otp.email_send_attempted on start", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rowCount: 1 });

    const { startRegistration } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await startRegistration(req({ email: "john@example.com" }), mres, mnext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "registration.started",
        category: "registration",
        outcome: "success",
        metadata: expect.objectContaining({ email: "john@example.com" }),
      })
    );
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "otp.email_send_attempted",
        category: "otp",
        outcome: "attempt",
        metadata: { email: "john@example.com" },
      })
    );
  });

  it("logs registration.email_verified failure on wrong code", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [sessionRow({ email_verified: false, current_step: 2 })],
    });
    mockVerifyOtp.mockRejectedValueOnce(new Error("incorrect code"));

    const { verifyEmailStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mnext = createMockNext();
    await verifyEmailStep(req({ registration_session_id: SESSION_ID, code: "999999" }), mockRes(), mnext);

    expect(mockVerifyOtp).toHaveBeenCalled();
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "registration.email_verified",
        category: "registration",
        outcome: "failure",
        metadata: {},
      })
    );
    const successLogs = mockLogEvent.mock.calls.filter(
      (call) =>
        call[0].eventType === "registration.email_verified" &&
        call[0].outcome === "success"
    );
    expect(successLogs).toHaveLength(0);
  });

  it("logs registration.completed with newUser.id", async () => {
    const clientQuery = vi.fn();
    const client = { query: clientQuery, release: vi.fn() };
    mockConnect.mockResolvedValue(client);

    clientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rowCount: 1 }) // status flip
      .mockResolvedValueOnce({
        rows: [
          {
            id: 7,
            username: "johndoe",
            email: "john@example.com",
            created_at: new Date("2026-08-04T00:00:00Z"),
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({}); // COMMIT

    mockQuery.mockResolvedValueOnce({ rows: [sessionRow({ current_step: 7 })] });

    const { finalizeStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await finalizeStep(req({ registration_session_id: SESSION_ID }), mres, mnext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        eventType: "registration.completed",
        category: "registration",
        outcome: "success",
        metadata: { username: "johndoe" },
      })
    );
  });

  it("logs otp.phone_send_attempted on phone step", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [sessionRow({ current_step: 5, phone_number: null })] })
      .mockResolvedValueOnce({ rows: [] }) // duplicate-phone check
      .mockResolvedValueOnce({ rowCount: 1 }); // UPDATE phone_number

    const { phoneStep } = await import(
      "../../../../../src/modules/auth/v1/registrationSessionController"
    );
    const mres = mockRes();
    const mnext = createMockNext();
    await phoneStep(req({ registration_session_id: SESSION_ID, phone_number: "+92 300 1234567" }), mres, mnext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "otp.phone_send_attempted",
        category: "otp",
        outcome: "attempt",
        metadata: { maskedPhone: "+92**********" },
      })
    );
  });
});