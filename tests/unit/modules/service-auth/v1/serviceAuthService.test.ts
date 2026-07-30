import { describe, it, expect, vi, beforeEach } from "vitest";
import jwt from "jsonwebtoken";

// ── Mock config ──
// We must mock config because it's a singleton loaded at module import time.
// setup.ts sets SERVICE_AUTH_PRIVATE_KEY_PATH to real RSA key paths in ./certs/,
// which would cause serviceAuthService to load RSA keys and sign with RS256.
// Our tests use HS256 (manually crafted tokens via jwt.sign with SERVICE_AUTH_SECRET),
// so we force HS256 mode via the mocked config.
vi.mock("../../../../../src/shared/config/config", () => ({
  config: Object.freeze({
    port: "9000",
    database_url: "postgresql://test:test@localhost:15432/aurex_test",
    nodeEnv: "test",
    jwt_secret: "test-jwt-secret-for-testing-only",
    vault_encryption_key: "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    ai_service_url: "http://localhost:18000",
    // Service auth config — force HS256 by pointing key paths to nonexistent files
    service_auth_secret: "test-service-auth-secret-32bytes!hex",
    service_auth_token_expiry_sec: 60,
    internal_api_key: "dev-internal-key",
    audit_log_dir: "/tmp/test-audit",
    cert_dir: "/tmp/test-certs",
    nonce_cleanup_interval: 300000,
    service_auth_private_key_path: "/dev/null/nonexistent-private.pem",
    service_auth_public_key_path: "/dev/null/nonexistent-public.pem",
  }),
  getRequiredEnv: (key: string) => {
    throw new Error(`Missing required env var in test mock: ${key}`);
  },
}));

// ── DB mock ──
const mockQuery = vi.fn().mockResolvedValue({ rows: [] });
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));

// ── Audit mock ──
vi.mock("../../../../../src/modules/service-auth/v1/auditService", () => ({
  writeAuditEntry: vi.fn(),
}));

const SERVICE_AUTH_SECRET = "test-service-auth-secret-32bytes!hex";

describe("modules/service-auth/v1/serviceAuthService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Restore default mockReturnValue cleared by clearAllMocks.
    // Without this, mockQuery() returns undefined and pool.query(...).catch()
    // inside issueCapabilityToken would throw.
    mockQuery.mockResolvedValue({ rows: [] });
  });

  // ── issueCapabilityToken ──────────────────────────────────────

  describe("issueCapabilityToken", () => {
    it("returns token and jti", async () => {
      const { issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = issueCapabilityToken(1, "notes:list", "trace-123");
      expect(result).toHaveProperty("token");
      expect(result).toHaveProperty("jti");
      expect(typeof result.token).toBe("string");
      expect(result.token.length).toBeGreaterThan(0);
    });

    it("sets correct issuer, scope, uid, and tid claims", async () => {
      const { issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = issueCapabilityToken(42, "vault:create", "trace-456");
      const decoded = jwt.verify(result.token, SERVICE_AUTH_SECRET) as Record<string, unknown>;
      expect(decoded.iss).toBe("aurex-backend");
      expect(decoded.sub).toBe("vault:create");
      expect(decoded.uid).toBe(42);
      expect(decoded.tid).toBe("trace-456");
    });

    it("includes rid in token when provided", async () => {
      const { issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = issueCapabilityToken(1, "notes:list", "trace-rid", "rid-7");
      const decoded = jwt.verify(result.token, SERVICE_AUTH_SECRET) as Record<string, unknown>;
      expect(decoded.rid).toBe("rid-7");
    });

    it("inserts nonce into DB with INSERT INTO service_auth_nonces", async () => {
      const { issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      issueCapabilityToken(1, "notes:list", "trace-123");
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO service_auth_nonces"),
        expect.arrayContaining([expect.any(String), expect.any(Date)])
      );
    });

    it("falls back to HS256 when RSA key is unavailable", async () => {
      const { issueCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = issueCapabilityToken(1, "notes:list", "trace-123");
      // HS256-signed token can be verified with the service_auth_secret
      const decoded = jwt.verify(result.token, SERVICE_AUTH_SECRET) as Record<string, unknown>;
      expect(decoded.iss).toBe("aurex-backend");
    });
  });

  // ── verifyCapabilityToken ─────────────────────────────────────

  describe("verifyCapabilityToken", () => {
    it("returns valid=true for correctly signed token with matching scope", async () => {
      // First Once absorbs issueCapabilityToken's fire-and-forget INSERT;
      // second Once provides nonce rowCount for verifyCapabilityToken.
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rowCount: 1 });
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-test");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(true);
      expect(result.payload).toBeDefined();
      expect(result.payload!.uid).toBe(1);
      expect(result.payload!.sub).toBe("notes:list");
    });

    it("rejects invalid signature (tampered token)", async () => {
      const { verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = await verifyCapabilityToken("invalid.token.here", "notes:list");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("invalid signature");
    });

    it("rejects malformed token format", async () => {
      const { verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = await verifyCapabilityToken("not-a-jwt", "notes:list");
      expect(result.valid).toBe(false);
    });

    it("rejects empty token string", async () => {
      const { verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = await verifyCapabilityToken("", "notes:list");
      expect(result.valid).toBe(false);
    });

    it("rejects token with invalid issuer", async () => {
      const wrongIssuerToken = jwt.sign(
        { iss: "attacker", sub: "notes:list", uid: 1, jti: "unique-jti", tid: "trace", exp: Math.floor(Date.now() / 1000) + 60 },
        SERVICE_AUTH_SECRET,
        { algorithm: "HS256" }
      );
      const { verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = await verifyCapabilityToken(wrongIssuerToken, "notes:list");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("invalid issuer");
    });

    it("rejects scope mismatch", async () => {
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "vault:list", "trace-test");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("scope mismatch");
    });

    it("rejects expired token (jwt.verify built-in expiry check catches it first)", async () => {
      const expiredToken = jwt.sign(
        { iss: "aurex-backend", sub: "notes:list", uid: 1, jti: "expired-jti", tid: "trace", exp: Math.floor(Date.now() / 1000) - 30 },
        SERVICE_AUTH_SECRET,
        { algorithm: "HS256" }
      );
      const { verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const result = await verifyCapabilityToken(expiredToken, "notes:list");
      expect(result.valid).toBe(false);
      // NOTE: jwt.verify throws TokenExpiredError before the custom expiry check
      // at step 3 in verifyCapabilityToken. The outer catch returns "invalid signature".
      // A proper fix would pass { ignoreExpiration: true } to jwt.verify and rely
      // on the custom clock-skew check.
      expect(result.reason).toBe("invalid signature");
    });

    it("rejects replayed token (nonce already consumed)", async () => {
      mockQuery.mockResolvedValueOnce({ rowCount: 0 }); // consumeNonce returns false
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-replay");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("replay detected");
    });

    it("accepts token with wildcard scope match (notes:list vs notes:*)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 1 }); // nonce UPDATE
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-wild");
      const result = await verifyCapabilityToken(token, "notes:*");
      expect(result.valid).toBe(true);
    });

    it("accepts token with exact non-wildcard scope match (vault:list vs vault:list)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 1 }); // nonce UPDATE
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "vault:list", "trace-exact");
      const result = await verifyCapabilityToken(token, "vault:list");
      expect(result.valid).toBe(true);
    });
  });

  // ── scopeMatches (tested indirectly via verify + direct crafted tokens) ──

  describe("scopeMatches", () => {
    it("exact match (notes:list == notes:list)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 1 }); // nonce UPDATE
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-exact");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(true);
    });

    it("wildcard match (notes:list vs notes:*)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 1 }); // nonce UPDATE
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-wc");
      const result = await verifyCapabilityToken(token, "notes:*");
      expect(result.valid).toBe(true);
    });

    it("non-matching scope returns false (vault:list vs notes:*)", async () => {
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "vault:list", "trace-no");
      // NOTE: scope check happens before nonce check, so we don't need a nonce mock
      const result = await verifyCapabilityToken(token, "notes:*");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("scope mismatch");
    });
  });

  // ── consumeNonce (tested via verify outputs) ────────────────

  describe("consumeNonce", () => {
    it("first consumption returns true (nonce available)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 1 }); // nonce UPDATE succeeds
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-consume-1");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(true);
    });

    it("second consumption returns false (nonce already used)", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })   // INSERT from issueCapabilityToken
        .mockResolvedValueOnce({ rowCount: 0 }); // nonce UPDATE returns 0 rows affected
      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-consume-2");
      const result = await verifyCapabilityToken(token, "notes:list");
      expect(result.valid).toBe(false);
      expect(result.reason).toBe("replay detected");
    });

    it("concurrent verify calls with same token yield exactly 1 success", async () => {
      // Override the default mock with one that simulates atomic DB behavior:
      // first UPDATE for a given jti returns rowCount=1, all subsequent return 0.
      const consumedJtis = new Set<string>();
      mockQuery.mockImplementation(async (queryText: string, params?: unknown[]) => {
        if (typeof queryText === "string" && queryText.includes("UPDATE service_auth_nonces")) {
          const jti = params?.[0] as string;
          if (!consumedJtis.has(jti)) {
            consumedJtis.add(jti);
            return { rowCount: 1, rows: [{}] };
          }
          return { rowCount: 0, rows: [] };
        }
        // INSERT — always succeeds
        if (typeof queryText === "string" && queryText.includes("INSERT INTO service_auth_nonces")) {
          return { rowCount: 1, rows: [] };
        }
        return { rowCount: 0, rows: [] };
      });

      const { issueCapabilityToken, verifyCapabilityToken } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const { token } = issueCapabilityToken(1, "notes:list", "trace-concurrent");

      const results = await Promise.all([
        verifyCapabilityToken(token, "notes:list"),
        verifyCapabilityToken(token, "notes:list"),
      ]);

      const successes = results.filter((r) => r.valid).length;
      expect(successes).toBe(1);
    });
  });

  // ── safeCompare ─────────────────────────────────────────────

  describe("safeCompare", () => {
    it("returns true for equal strings", async () => {
      const { safeCompare } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      expect(safeCompare("abc", "abc")).toBe(true);
    });

    it("returns false for different strings", async () => {
      const { safeCompare } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      expect(safeCompare("abc", "xyz")).toBe(false);
    });

    it("handles empty strings", async () => {
      const { safeCompare } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      expect(safeCompare("", "")).toBe(true);
      expect(safeCompare("", "a")).toBe(false);
    });

    it("handles different-length strings", async () => {
      const { safeCompare } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      expect(safeCompare("short", "verylongstring")).toBe(false);
    });
  });

  // ── startNonceCleanup ──────────────────────────────────────

  describe("startNonceCleanup", () => {
    it("returns a timer handle", async () => {
      const { startNonceCleanup } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const timer = startNonceCleanup(60000);
      expect(timer).toBeDefined();
      expect(typeof timer).toBe("object");
      clearInterval(timer);
    });

    it("runs cleanup DELETE query on interval", async () => {
      vi.useFakeTimers();
      mockQuery.mockResolvedValue({ rowCount: 0 });
      const { startNonceCleanup } = await import("../../../../../src/modules/service-auth/v1/serviceAuthService");
      const timer = startNonceCleanup(1000);
      vi.advanceTimersByTime(1000);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("DELETE FROM service_auth_nonces")
      );
      clearInterval(timer);
      vi.useRealTimers();
    });
  });
});
