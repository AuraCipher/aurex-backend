import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: { recovery_ttl_minutes: 45 },
}));

const sha256 = (raw: string): string =>
  crypto.createHash("sha256").update(raw).digest("hex");

describe("modules/auth/v1/recoveryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requestRecoveryToken returns a raw token, stores ONLY its sha256, cleans up ALL prior rows, TTL from config", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }); // opportunistic DELETE
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }); // INSERT

    const service = await import("../../../../../src/modules/auth/v1/recoveryService");
    const raw = await service.requestRecoveryToken(7);

    // Raw token: 32 bytes of base64url (~43 chars) — never stored as-is.
    expect(raw).toBeTruthy();
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);

    // 1) Opportunistic cleanup ran BEFORE the insert (one link per account).
    expect(mockQuery.mock.calls[0][0]).toContain(
      "DELETE FROM password_recovery_tokens"
    );
    expect(mockQuery.mock.calls[0][1]).toEqual([7]);

    // 2) INSERT persists sha256(raw), NOT the raw token.
    const insertSql = mockQuery.mock.calls[1][0] as string;
    const insertArgs = mockQuery.mock.calls[1][1] as [number, string, Date];
    expect(insertSql).toContain("INSERT INTO password_recovery_tokens");
    expect(insertArgs[0]).toBe(7);
    expect(insertArgs[1]).toBe(sha256(raw));
    expect(insertArgs[1]).not.toBe(raw);

    // 3) TTL comes from config (45m default knob), not a hardcoded literal.
    const ttlMs = 45 * 60 * 1000;
    expect(Math.abs(insertArgs[2].getTime() - (Date.now() + ttlMs))).toBeLessThan(1500);
  });

  it("getRecoveryToken looks up by sha256(raw) and returns the full row", async () => {
    const row = {
      id: 11,
      user_id: 7,
      token_hash: sha256("raw-token-xyz"),
      created_at: new Date(),
      expires_at: new Date(Date.now() + 3600_000),
      consumed_at: null,
    };
    mockQuery.mockResolvedValueOnce({ rows: [row] });

    const service = await import("../../../../../src/modules/auth/v1/recoveryService");
    const found = await service.getRecoveryToken("raw-token-xyz");

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("WHERE token_hash = $1"),
      [sha256("raw-token-xyz")]
    );
    expect(found).toEqual(row);
  });

  it("getRecoveryToken returns null when no row matches the hash", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const service = await import("../../../../../src/modules/auth/v1/recoveryService");
    const found = await service.getRecoveryToken("ghost-token");
    expect(found).toBeNull();
  });

  it("consumeRecoveryToken CASes on consumed_at IS NULL — true when rowCount 1", async () => {
    const tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }) };

    const service = await import("../../../../../src/modules/auth/v1/recoveryService");
    const ok = await service.consumeRecoveryToken(tx as never, 5);

    expect(ok).toBe(true);
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE password_recovery_tokens SET consumed_at = now()"),
      expect.arrayContaining([5])
    );
  });

  it("consumeRecoveryToken returns false (double-consume race) when rowCount 0", async () => {
    const tx = { query: vi.fn().mockResolvedValue({ rowCount: 0 }) };

    const service = await import("../../../../../src/modules/auth/v1/recoveryService");
    const ok = await service.consumeRecoveryToken(tx as never, 5);

    expect(ok).toBe(false);
  });
});