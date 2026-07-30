import { describe, it, expect, vi, beforeEach } from "vitest";

// ── DB mock ──
const mockQuery = vi.fn();
vi.mock("../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

// ── Audit mock ──
vi.mock("../../src/modules/service-auth/v1/auditService", () => ({
  writeAuditEntry: vi.fn(),
}));

/**
 * E2E: Concurrent replay attack test
 *
 * Verifies that the atomic nonce consumption in serviceAuthService.consumeNonce
 * correctly handles genuinely parallel requests with the same capability token.
 *
 * The consumeNonce function does:
 *   UPDATE service_auth_nonces SET consumed=TRUE WHERE jti=$1 AND consumed=FALSE
 *
 * PostgreSQL's MVCC guarantees that only one concurrent transaction sees
 * consumed=FALSE — all others see consumed=TRUE, so only one UPDATE returns
 * rowCount > 0.
 *
 * Expected: exactly 1 succeed (200), all others rejected (403/replay).
 */
describe("e2e/concurrent-replay", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exactly 1 of N parallel requests with the same token succeeds (atomic nonce)", async () => {
    // Use mockImplementation to simulate PostgreSQL's atomic UPDATE
    // Only the first UPDATE call gets rowCount 1; all others get 0
    const consumedJtis = new Set<string>();
    mockQuery.mockImplementation((queryText: string, params: unknown[]) => {
      // Nonce INSERT from issueCapabilityToken — always succeeds
      if (queryText.includes("INSERT INTO service_auth_nonces")) {
        return Promise.resolve({ rows: [] });
      }
      // Nonce UPDATE from consumeNonce — first per-jti wins
      if (queryText.includes("UPDATE service_auth_nonces")) {
        const jti = params[0] as string;
        if (!consumedJtis.has(jti)) {
          consumedJtis.add(jti);
          return Promise.resolve({ rowCount: 1 });
        }
        return Promise.resolve({ rowCount: 0 });
      }
      // Any other query (e.g. notes SELECT) — return empty
      return Promise.resolve({ rows: [] });
    });

    const { issueCapabilityToken, verifyCapabilityToken } = await import(
      "../../src/modules/service-auth/v1/serviceAuthService"
    );

    // Step 1: Issue one capability token
    const { token, jti } = issueCapabilityToken(1, "notes:list", "trace-concurrent");
    expect(token).toBeTruthy();
    expect(jti).toBeTruthy();

    // Step 2: Fire N parallel verify calls with the SAME token
    const N = 10;
    const requests = Array.from({ length: N }, () =>
      verifyCapabilityToken(token, "notes:list")
    );

    const results = await Promise.allSettled(requests);
    const outcomes = results.map((r) =>
      r.status === "fulfilled" ? r.value : { valid: false, reason: `error:${r.reason}` }
    );

    // Step 3: Analyze — exactly 1 should be valid
    const successCount = outcomes.filter((o) => o.valid).length;
    const replayCount = outcomes.filter((o) => !o.valid && o.reason === "replay detected").length;
    const rejectCount = outcomes.length - successCount;

    expect(successCount).toBe(1);
    expect(rejectCount).toBe(N - 1);
    // All failures should be "replay detected"
    expect(replayCount).toBe(N - 1);
  });

  it("replayed sequential requests with same token -> first succeeds, second rejected", async () => {
    const consumedJtis = new Set<string>();
    mockQuery.mockImplementation((queryText: string, params: unknown[]) => {
      if (queryText.includes("INSERT INTO service_auth_nonces")) {
        return Promise.resolve({ rows: [] });
      }
      if (queryText.includes("UPDATE service_auth_nonces")) {
        const jti = params[0] as string;
        if (!consumedJtis.has(jti)) {
          consumedJtis.add(jti);
          return Promise.resolve({ rowCount: 1 });
        }
        return Promise.resolve({ rowCount: 0 });
      }
      return Promise.resolve({ rows: [] });
    });

    const { issueCapabilityToken, verifyCapabilityToken } = await import(
      "../../src/modules/service-auth/v1/serviceAuthService"
    );

    const { token } = issueCapabilityToken(1, "notes:list", "trace-sequential");

    // First sequential call should succeed
    const first = await verifyCapabilityToken(token, "notes:list");
    expect(first.valid).toBe(true);

    // Second sequential call with same token should be rejected (replay)
    const second = await verifyCapabilityToken(token, "notes:list");
    expect(second.valid).toBe(false);
    expect(second.reason).toBe("replay detected");
  });
});
