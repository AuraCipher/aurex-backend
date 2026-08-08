import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const { mockHash } = vi.hoisted(() => ({
  mockHash: vi.fn().mockResolvedValue("$2a$12$mockhashvalue"),
}));
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("bcryptjs", () => ({
  hash: mockHash,
  default: { hash: mockHash },
}));

describe("modules/admin/v1/users/AdminUserService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAllUsersData returns all users with limit", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, email: "test@test.com" }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getAllUsersData(10);
    expect(result).toHaveLength(1);
    // L4: explicit keep-column list, and NO excluded credential columns.
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("FROM users");
    expect(sql).toContain("is_phone_verified");
    expect(sql).toContain("forced_password_reset");
    expect(sql).not.toContain("SELECT *");
    expect(sql).not.toContain("password_hash");
    expect(sql).not.toContain("voice_passphrase");
    expect(sql).not.toContain("voice_embedding_bytes");
    expect(sql).not.toContain("voice_calibration_embedding_bytes");
    expect(sql).not.toContain("better_auth_user_id");
    expect(params).toEqual([10]);
  });

  it("getUsers returns paginated results with search", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, email: "test@test.com" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "1" }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUsers(1, 10, "test");
    expect(result.users).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
  });

  it("getUserDetail returns user with voice logs", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: "1", email: "test@test.com" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ success: true, voice_score: 0.9 }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUserDetail("1");
    expect(result?.user.id).toBe("1");
    expect(result?.voiceLogs).toHaveLength(1);
  });

  it("getUserDetail returns null when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUserDetail("999");
    expect(result).toBeNull();
  });

  // ── unlockUser (manual support unlock) ────────────────────────────────────

  it("unlockUser clears forced_password_reset and revokes ALL sessions (default) in one tx", async () => {
    const tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }), release: vi.fn() };
    mockConnect.mockResolvedValue(tx);

    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const ok = await service.unlockUser(7);

    expect(ok).toBe(true);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(tx.query).toHaveBeenCalledWith("BEGIN");
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE users SET forced_password_reset = FALSE"),
      [7]
    );
    // Default: the attacker's live sessions do NOT survive the unlock.
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM sessions"),
      [7]
    );
    expect(tx.query).toHaveBeenCalledWith("COMMIT");
    expect(tx.release).toHaveBeenCalled();
  });

  it("unlockUser with new_password also rotates BOTH password stores", async () => {
    const tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }), release: vi.fn() };
    mockConnect.mockResolvedValue(tx);

    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const ok = await service.unlockUser(7, { new_password: "BrandNew123!" });

    expect(ok).toBe(true);
    expect(mockHash).toHaveBeenCalledWith("BrandNew123!", 12);
    // Support reset rotates the business users hash too (the login gate
    // bcrypt-checks users.password_hash before better-auth).
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE users SET password_hash = $1"),
      ["$2a$12$mockhashvalue", 7]
    );
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE betteraccounts"),
      expect.arrayContaining(["$2a$12$mockhashvalue", 7])
    );
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM sessions"),
      [7]
    );
  });

  it("unlockUser with revoke_sessions:false clears the flag but keeps sessions", async () => {
    const tx = { query: vi.fn().mockResolvedValue({ rowCount: 1 }), release: vi.fn() };
    mockConnect.mockResolvedValue(tx);

    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const ok = await service.unlockUser(7, { revoke_sessions: false });

    expect(ok).toBe(true);
    expect(tx.query).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE users SET forced_password_reset = FALSE"),
      [7]
    );
    expect(
      tx.query.mock.calls.some((c: unknown[]) =>
        String(c[0]).includes("DELETE FROM sessions")
      )
    ).toBe(false);
  });

  it("unlockUser returns false (nothing persisted) when the user does not exist", async () => {
    // Every statement (BEGIN/UPDATE) reports 0 rows so the users UPDATE guard
    // triggers the ROLLBACK path.
    const tx = {
      query: vi.fn().mockResolvedValue({ rowCount: 0 }),
      release: vi.fn(),
    };
    mockConnect.mockResolvedValue(tx);

    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const ok = await service.unlockUser(999);

    expect(ok).toBe(false);
    expect(tx.query).toHaveBeenCalledWith("ROLLBACK");
    expect(tx.query).not.toHaveBeenCalledWith("COMMIT");
  });

  it("unlockUser surfaces DB errors through next/throw (rollback + release)", async () => {
    const tx = { query: vi.fn().mockRejectedValueOnce(new Error("tx boom")), release: vi.fn() };
    mockConnect.mockResolvedValue(tx);

    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    await expect(service.unlockUser(7)).rejects.toThrow("tx boom");
    expect(tx.query).toHaveBeenCalledWith("ROLLBACK");
    expect(tx.release).toHaveBeenCalled();
  });
});
