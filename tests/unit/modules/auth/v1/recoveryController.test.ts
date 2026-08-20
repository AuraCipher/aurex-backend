import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createBcryptModule } from "../../../../fixtures/mock-bcrypt";

const { mockHash } = createBcryptModule();
const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockSendNotificationEmail = vi.fn();
const mockLogEvent = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("bcryptjs", () => ({
  hash: mockHash,
  compare: vi.fn(),
  default: { hash: mockHash, compare: vi.fn() },
}));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    recovery_ttl_minutes: 45,
    backend_public_base_url: "http://localhost:9000",
  },
}));
vi.mock("../../../../../src/shared/config/emailService", () => ({
  sendNotificationEmail: mockSendNotificationEmail,
}));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

const sha256 = (raw: string): string =>
  crypto.createHash("sha256").update(raw).digest("hex");

const LOCKED_VERIFIED = {
  id: 7,
  email: "victim@test.com",
  is_verified: true,
  forced_password_reset: true,
};

const TOKEN_ROW = {
  id: 41,
  user_id: 7,
  token_hash: sha256("raw-token-abc"),
  created_at: new Date(),
  expires_at: new Date(Date.now() + 3600_000),
  consumed_at: null,
};

describe("modules/auth/v1/recoveryController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;
  let tx: any;

  beforeEach(() => {
    tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }), release: vi.fn() };
    mockConnect.mockResolvedValue(tx);
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
    mockConnect.mockResolvedValue(tx);
    tx.query.mockResolvedValue({ rowCount: 1 });
  });

  // ── POST /recover/request ────────────────────────────────────────────────

  describe("requestRecovery", () => {
    it("locked+verified account → 200 neutral + emails the raw token + recovery link", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [LOCKED_VERIFIED] }) // user SELECT
        .mockResolvedValueOnce({ rowCount: 0 })            // opportunistic DELETE
        .mockResolvedValueOnce({ rowCount: 1 });           // token INSERT
      mockReq.body = { identifier: "victim@test.com" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      // Neutral 200 — identical shape to every other branch.
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        message:
          "If this account is locked for security review, a reset link has been sent to the account's email address.",
      });
      expect(mockNext).not.toHaveBeenCalled();

      // The email carries the raw token + a plainly-worded link.
      expect(mockSendNotificationEmail).toHaveBeenCalledTimes(1);
      const email = mockSendNotificationEmail.mock.calls[0];
      expect(email[0]).toBe("victim@test.com");
      expect(email[1]).toBe("Reset your Aurex password");
      const body = email[2] as string;
      expect(body).toContain("http://localhost:9000/api/v1/auth/recover/validate?token=");

      // The token inside the email is the RAW form; the DB stored sha256 only.
      const rawFromEmail = body.match(/token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
      expect(rawFromEmail).toBeTruthy();
      const insertArgs = mockQuery.mock.calls[2][1] as [number, string, Date];
      expect(insertArgs[1]).toBe(sha256(rawFromEmail));
      expect(insertArgs[1]).not.toBe(rawFromEmail);
    });

    it("unknown identifier → 200 neutral, NO email (anti-enumeration)", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockReq.body = { identifier: "ghost@nowhere.com" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
      expect(mockSendNotificationEmail).not.toHaveBeenCalled();
    });

    it("locked but UNVERIFIED account → 200 neutral, NO email", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...LOCKED_VERIFIED, is_verified: false }],
      });
      mockReq.body = { identifier: "victim@test.com" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
      expect(mockSendNotificationEmail).not.toHaveBeenCalled();
    });

    it("unlocked (non-locked) account → 200 neutral, NO email", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...LOCKED_VERIFIED, forced_password_reset: false }],
      });
      mockReq.body = { identifier: "victim@test.com" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
      expect(mockSendNotificationEmail).not.toHaveBeenCalled();
    });

    it("normalizes an @-bearing identifier (trim + lowercase) for the lookup", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockReq.body = { identifier: "  VICTIM@TEST.COM  " };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("WHERE email = $1 OR LOWER(username) = LOWER($1)"),
        ["victim@test.com"]
      );
    });

    it("token issuance failure → still 200 neutral, NO email (nothing to email)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [LOCKED_VERIFIED] })
        .mockResolvedValueOnce({ rowCount: 0 }) // DELETE ok
        .mockRejectedValueOnce(new Error("insert boom")); // INSERT fails
      mockReq.body = { identifier: "victim@test.com" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.requestRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
      expect(mockSendNotificationEmail).not.toHaveBeenCalled();
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  // ── GET /recover/validate ────────────────────────────────────────────────

  describe("validateRecovery", () => {
    it("valid unconsumed unexpired token → 200 { success: true }", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
      mockReq.query = { token: "raw-token-abc" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith({ success: true });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("missing token → 403 recovery_token_invalid", async () => {
      mockReq.query = {};

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_invalid");
    });

    it("no row for the token → 403 recovery_token_invalid", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockReq.query = { token: "raw-token-ghost" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_invalid");
    });

    it("already-consumed token → 403 recovery_token_used", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...TOKEN_ROW, consumed_at: new Date() }],
      });
      mockReq.query = { token: "raw-token-abc" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_used");
    });

    it("expired token → 403 recovery_token_expired", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...TOKEN_ROW, expires_at: new Date(Date.now() - 1000) }],
      });
      mockReq.query = { token: "raw-token-abc" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_expired");
    });

    it("validate NEVER consumes the token", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
      mockReq.query = { token: "raw-token-abc" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.validateRecovery(mockReq, mockRes, mockNext);

      expect(mockQuery).toHaveBeenCalledTimes(1); // lookup only, no UPDATE
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  // ── POST /recover/consume ────────────────────────────────────────────────

  describe("consumeRecovery", () => {
    it("valid token → resets BOTH stores, clears the lock, deletes ALL sessions, consumes token — one tx", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] }); // token lookup
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true })
      );
      expect(mockNext).not.toHaveBeenCalled();
      // bcrypt cost-12 ran (before the tx).
      expect(mockHash).toHaveBeenCalledWith("NewPass123!", 12);

      // ONE transaction on a connected client: BEGIN → statements → COMMIT.
      expect(mockConnect).toHaveBeenCalledTimes(1);
      expect(tx.query).toHaveBeenCalledWith("BEGIN");
      expect(tx.query).toHaveBeenCalledWith("COMMIT");

      const newHash = "$2a$12$hashedpasswordmockvalue";
      // Dual-store password rotation + lock clear (users) …
      expect(tx.query).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE users"),
        expect.arrayContaining([newHash, 7])
      );
      expect(tx.query).toHaveBeenCalledWith(
        expect.stringContaining("forced_password_reset = FALSE"),
        expect.arrayContaining([newHash, 7])
      );
      // … better-auth credential account …
      expect(tx.query).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE betteraccounts"),
        expect.arrayContaining([newHash, 7])
      );
      // … revoke-ALL sessions (processWasNotMeAlert pattern) …
      expect(tx.query).toHaveBeenCalledWith(
        expect.stringContaining("DELETE FROM sessions"),
        [7]
      );
      // … and the single-use CAS consume, in the SAME transaction.
      expect(tx.query).toHaveBeenCalledWith(
        expect.stringContaining("consumed_at IS NULL"),
        [41]
      );
      expect(tx.release).toHaveBeenCalled();
    });

    it("too-short newPassword → 400 BEFORE any DB work", async () => {
      mockReq.body = { token: "raw-token-abc", newPassword: "short" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(mockQuery).not.toHaveBeenCalled();
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("unknown token → 403 recovery_token_invalid, NO tx", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      mockReq.body = { token: "ghost-token", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_invalid");
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("expired token → 403 recovery_token_expired, NO tx", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...TOKEN_ROW, expires_at: new Date(Date.now() - 1000) }],
      });
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_expired");
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("used token → 403 recovery_token_used, NO tx", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...TOKEN_ROW, consumed_at: new Date() }],
      });
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_used");
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("user row vanished → ROLLBACK + 403 recovery_token_invalid, no COMMIT", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
      // The users UPDATE returns 0 rows → the whole tx rolls back.
      tx.query.mockImplementation((sql: string) =>
        sql.includes("UPDATE users") ? { rowCount: 0 } : { rowCount: 1 }
      );
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_invalid");
      expect(tx.query).toHaveBeenCalledWith("ROLLBACK");
      expect(tx.query).not.toHaveBeenCalledWith("COMMIT");
    });

    it("double-consume race (CAS rowCount 0) → ROLLBACK + 403 recovery_token_used", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
      tx.query.mockImplementation((sql: string) =>
        sql.includes("consumed_at IS NULL") ? { rowCount: 0 } : { rowCount: 1 }
      );
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe("recovery_token_used");
      expect(tx.query).toHaveBeenCalledWith("ROLLBACK");
      expect(tx.query).not.toHaveBeenCalledWith("COMMIT");
      expect(mockRes.json).not.toHaveBeenCalled();
    });

    it("DB error in the tx → ROLLBACK and rethrown to next(err)", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
      tx.query.mockRejectedValueOnce(new Error("tx boom"));
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

      const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
      await controller.consumeRecovery(mockReq, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.objectContaining({ message: "tx boom" }));
      expect(tx.query).toHaveBeenCalledWith("ROLLBACK");
      expect(tx.release).toHaveBeenCalled();
    });
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs recovery.requested on token issuance", async () => {
    mockSendNotificationEmail.mockResolvedValue(undefined);
    mockQuery
      .mockResolvedValueOnce({ rows: [LOCKED_VERIFIED] })
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: 1 });
    mockReq.body = { identifier: "victim@test.com" };

    const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
    await controller.requestRecovery(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        eventType: "recovery.requested",
        category: "recovery",
        outcome: "success",
        metadata: {},
      })
    );
  });

  it("logs recovery.code_verified failure on invalid token", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockReq.query = { token: "raw-token-ghost" };

    const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
    await controller.validateRecovery(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: null,
        eventType: "recovery.code_verified",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      })
    );
  });

  it("logs recovery.consumed and device.revoked_all on consume success", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
    mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

    const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
    await controller.consumeRecovery(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        eventType: "recovery.consumed",
        category: "recovery",
        outcome: "success",
        metadata: {},
      })
    );
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        eventType: "device.revoked_all",
        category: "device",
        outcome: "success",
        metadata: {},
      })
    );
  });

  it("logs recovery.failed on CAS race", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [TOKEN_ROW] });
    tx.query.mockImplementation((sql: string) =>
      sql.includes("consumed_at IS NULL") ? { rowCount: 0 } : { rowCount: 1 }
    );
    mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };

    const controller = await import("../../../../../src/modules/auth/v1/recoveryController");
    await controller.consumeRecovery(mockReq, mockRes, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        eventType: "recovery.failed",
        category: "recovery",
        outcome: "failure",
        metadata: {},
      })
    );
  });
});