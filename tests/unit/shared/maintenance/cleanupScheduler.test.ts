import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockQuery = vi.fn();

vi.mock("../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

/** Flatten every SQL statement the sweep issued, whitespace-normalized. */
function issuedSql(): string[] {
  return mockQuery.mock.calls.map((call) => String(call[0]).replace(/\s+/g, " ").trim());
}

describe("shared/maintenance/cleanupScheduler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockResolvedValue({ rowCount: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sweeps every orphan-prone table exactly once per run", async () => {
    const { runOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );

    const results = await runOrphanCleanup();

    expect(results.map((r) => r.label)).toEqual([
      "registration_sessions",
      "login_otps",
      "login_alert_tokens",
      "password_recovery_tokens",
      "sessions",
    ]);
    expect(mockQuery).toHaveBeenCalledTimes(5);
  });

  it("only ever issues DELETEs against the expected tables", async () => {
    const { runOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );
    await runOrphanCleanup();

    const sql = issuedSql();
    expect(sql.every((s) => s.startsWith("DELETE FROM"))).toBe(true);
    expect(sql[0]).toContain("DELETE FROM registration_sessions");
    expect(sql[1]).toContain("DELETE FROM login_otps");
    expect(sql[2]).toContain("DELETE FROM login_alert_tokens");
    expect(sql[3]).toContain("DELETE FROM password_recovery_tokens");
    expect(sql[4]).toContain("DELETE FROM sessions");
  });

  it("applies the retention grace to every expires_at predicate", async () => {
    const { runOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );
    const { config } = await import("../../../../src/shared/config/config");
    await runOrphanCleanup();

    // Each sweep passes the grace window as its first parameter.
    for (const call of mockQuery.mock.calls) {
      expect((call[1] as unknown[])[0]).toBe(config.orphan_retention_hours);
    }
  });

  it("sweeps consumed one-shot rows as well as expired ones, both under the retention grace", async () => {
    const { runOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );
    await runOrphanCleanup();

    const sql = issuedSql();
    for (const statement of [sql[1], sql[2], sql[3]]) {
      expect(statement).toContain("consumed_at IS NOT NULL");
      expect(statement).toContain("consumed_at < now()");
      expect(statement).toContain("expires_at <");
    }
  });

  it("bounds sessions by BOTH the sliding expiry and the absolute ceiling", async () => {
    const { runOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );
    const { config } = await import("../../../../src/shared/config/config");
    await runOrphanCleanup();

    const sessionsCall = mockQuery.mock.calls[4];
    const sql = String(sessionsCall[0]).replace(/\s+/g, " ");
    expect(sql).toContain('"expiresAt" <');
    expect(sql).toContain('"createdAt" <');
    expect((sessionsCall[1] as unknown[])[1]).toBe(config.session_absolute_max_seconds);
  });

  it("reports the number of rows each sweep deleted", async () => {
    mockQuery.mockResolvedValue({ rowCount: 3 });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const { runOrphanCleanup } = await import(
        "../../../../src/shared/maintenance/cleanupScheduler"
      );
      const results = await runOrphanCleanup();
      expect(results.every((r) => r.deleted === 3)).toBe(true);
      expect(log).toHaveBeenCalledWith(expect.stringContaining("removed 3 orphaned"));
    } finally {
      log.mockRestore();
    }
  });

  it("a failing sweep never aborts the remaining sweeps", async () => {
    mockQuery
      .mockRejectedValueOnce(new Error("relation does not exist"))
      .mockResolvedValue({ rowCount: 1 });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { runOrphanCleanup } = await import(
        "../../../../src/shared/maintenance/cleanupScheduler"
      );
      const results = await runOrphanCleanup();

      expect(mockQuery).toHaveBeenCalledTimes(5);
      expect(results[0]).toEqual({ label: "registration_sessions", deleted: 0 });
      expect(results[4]).toEqual({ label: "sessions", deleted: 1 });
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("registration_sessions sweep failed"),
        expect.anything()
      );
    } finally {
      error.mockRestore();
    }
  });

  it("startOrphanCleanup runs one sweep immediately, then again on each tick", async () => {
    // Real timers: the immediate sweep is fire-and-forget async, and waitFor
    // needs a real clock to poll. Interval is short so the second tick is fast.
    const { startOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );

    const timer = startOrphanCleanup(50);
    try {
      await vi.waitFor(() => {
        expect(mockQuery.mock.calls.length).toBeGreaterThanOrEqual(5);
      });
      const afterImmediate = mockQuery.mock.calls.length;
      await vi.waitFor(() => {
        expect(mockQuery.mock.calls.length).toBeGreaterThanOrEqual(afterImmediate + 5);
      });
    } finally {
      clearInterval(timer);
    }
  });

  it("startOrphanCleanup falls back to the configured interval between ticks", async () => {
    const { startOrphanCleanup } = await import(
      "../../../../src/shared/maintenance/cleanupScheduler"
    );
    const { config } = await import("../../../../src/shared/config/config");

    // Spy setInterval to capture the interval without waiting an hour.
    const realSetInterval = global.setInterval;
    let capturedMs: number | undefined;
    const spy = vi.spyOn(global, "setInterval").mockImplementation(((fn: TimerHandler, ms?: number) => {
      capturedMs = ms;
      return realSetInterval(fn as () => void, 50);
    }) as typeof setInterval);

    const timer = startOrphanCleanup();
    try {
      expect(capturedMs).toBe(config.orphan_cleanup_interval);
      await vi.waitFor(() => {
        expect(mockQuery.mock.calls.length).toBeGreaterThanOrEqual(5);
      });
    } finally {
      clearInterval(timer);
      spy.mockRestore();
    }
  });
});
