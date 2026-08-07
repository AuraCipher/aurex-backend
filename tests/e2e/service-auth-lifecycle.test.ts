import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// ── Module-level mocks ──────────────────────────────────────────
const mockQuery = vi.fn();
const mockSign = vi.fn();
const mockVerify = vi.fn();

vi.mock("../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("jsonwebtoken", () => ({
  default: { sign: mockSign, verify: mockVerify },
}));

// The user-JWT verifier has been migrated to better-auth. service-auth's
// dualAuth fallback still forwards `Authorization: Bearer ...` calls into
// jwtTokenVerifier, which now resolves identity via auth.api.getSession.
const mockGetSession = vi.fn();
vi.mock("../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: mockGetSession } },
}));

// ── Helpers ─────────────────────────────────────────────────────

/**
 * Configures pool.query to track consumed nonces atomically.
 * First UPDATE for a given jti returns rowCount 1; subsequent calls for the
 * same jti return rowCount 0 (simulating PostgreSQL's MVCC atomic UPDATE).
 * All other queries (INSERT, SELECT, DELETE) return { rows: [] }.
 */
function mockNonceTracking() {
  const consumed = new Set<string>();
  mockQuery.mockImplementation((text: string, params: unknown[]) => {
    if (text.includes("UPDATE service_auth_nonces")) {
      const jti = params[0] as string;
      if (consumed.has(jti)) {
        return Promise.resolve({ rowCount: 0 });
      }
      consumed.add(jti);
      return Promise.resolve({ rowCount: 1 });
    }
    return Promise.resolve({ rows: [] });
  });
}

/**
 * Returns a valid capability-token payload for mockVerify.
 * All default values pass the issuer/scope/expiry checks in
 * verifyCapabilityToken.
 */
function validTokenPayload(overrides: Record<string, unknown> = {}) {
  return {
    iss: "aurex-backend",
    sub: "notes:*",
    uid: 1,
    jti: "jti-flow-" + Math.random().toString(36).slice(2, 10),
    tid: "trace-flow-test",
    exp: Math.floor(Date.now() / 1000) + 60,
    ...overrides,
  };
}

// ── Test suite ──────────────────────────────────────────────────

describe("E2E: Service-auth flow", () => {
  let app: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = (await import("../../src/app")).default;
  });

  // ── Token issuance ──────────────────────────────────────────────

  describe("Token issuance (POST /api/v1/internal/token)", () => {
    it("issues a capability token with valid API key -> 200", async () => {
      mockSign.mockReturnValue("mock-token-abc");
      mockQuery.mockResolvedValue({ rows: [] });
      // Node derives uid from the verified end-user JWT.
      mockGetSession.mockReset().mockResolvedValue({
        user: { id: "better-uuid", business_user_id: 1 },
      });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ uid: 1, scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBe("mock-token-abc");
      expect(res.body.jti).toBeTruthy();
      expect(res.body.exp_in).toBeGreaterThan(0);
    });

    it("rejects token issuance without API key -> 401", async () => {
      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ uid: 1, scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(401);
      expect(res.body.message).toContain("Invalid internal API key");
    });

    it("rejects token issuance with wrong API key -> 401", async () => {
      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "wrong-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ uid: 1, scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(401);
      expect(res.body.message).toContain("Invalid internal API key");
    });

    it("rejects token issuance when end-user JWT is missing -> 401", async () => {
      mockQuery.mockResolvedValue({ rows: [] });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .send({ scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Missing end-user token");
    });

    it("rejects token issuance when end-user JWT is invalid/expired -> 401", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      // No valid session resolves (expired/invalid end-user JWT).
      mockGetSession.mockReset().mockResolvedValue({ user: null });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "expired-user-jwt")
        .send({ scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(401);
    });

    it("rejects token issuance when scope not allowed -> 403", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      mockGetSession.mockReset().mockResolvedValue({
        user: { id: "better-uuid", business_user_id: 1 },
      });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ scope: "sys:admin", tid: "trace-e2e" });

      expect(res.status).toBe(403);
    });

    it("mints token with VERIFIED uid, ignoring a forged body uid -> 200", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      mockSign.mockReturnValue("mock-token-abc");
      mockGetSession.mockReset().mockResolvedValue({
        user: { id: "better-uuid", business_user_id: 1 },
      });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        // Forged body uid — must be ignored in favour of the verified JWT uid.
        .send({ uid: 999, scope: "notes:*", tid: "trace-e2e" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBe("mock-token-abc");
    });

    it("rejects token issuance when scope is missing -> 400", async () => {
      mockQuery.mockResolvedValue({ rows: [] });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .send({ uid: 1, tid: "trace-e2e" });

      expect(res.status).toBe(400);
    });

    it("rejects token issuance when tid is missing -> 400", async () => {
      mockQuery.mockResolvedValue({ rows: [] });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .send({ uid: 1, scope: "notes:*" });

      expect(res.status).toBe(400);
    });
  });

  // ── Internal health ────────────────────────────────────────────

  describe("Internal health (GET /api/v1/internal/health)", () => {
    it("returns ok with valid API key -> 200", async () => {
      const res = await request(app)
        .get("/api/v1/internal/health")
        .set("x-internal-api-key", "dev-internal-key");

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
    });

    it("rejects without API key -> 401", async () => {
      const res = await request(app).get("/api/v1/internal/health");
      expect(res.status).toBe(401);
    });

    it("rejects with wrong API key -> 401", async () => {
      const res = await request(app)
        .get("/api/v1/internal/health")
        .set("x-internal-api-key", "wrong-key");

      expect(res.status).toBe(401);
    });
  });

  // ── Protected endpoint: service token ──────────────────────────

  describe("Protected endpoint with service token (GET /api/v1/notes)", () => {
    it("allows valid service token with matching scope -> 200", async () => {
      mockVerify.mockReturnValue(validTokenPayload());
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "any-valid-token");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("returns 401 when no auth header is present", async () => {
      const res = await request(app).get("/api/v1/notes");

      expect(res.status).toBe(401);
      expect(res.body.message).toContain("Authentication required");
    });

    it("replays same token -> second request 403", async () => {
      mockSign.mockReturnValue("replay-test-token");
      mockNonceTracking();
      mockGetSession.mockReset().mockResolvedValue({
        user: { id: "better-uuid", business_user_id: 1 },
      });

      // Issue a token through the internal endpoint
      const issueRes = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ uid: 1, scope: "notes:*", tid: "trace-replay" });
      expect(issueRes.status).toBe(200);
      const token = issueRes.body.token;

      // Set up mockVerify to return a valid capability-token payload
      const payload = validTokenPayload();
      mockVerify.mockReturnValue(payload);

      // First use — consumes the nonce
      const first = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", token);

      // The notes controller needs its own pool query results.
      // mockNonceTracking() already handles the nonce UPDATE via mockImplementation.
      // The GET /api/v1/notes controller does: pool.query(SELECT ... FROM notes ...)
      // which falls through to { rows: [] } in mockNonceTracking.
      // It returns { success: true, data: [] }.
      expect(first.status).toBe(200);

      // Second use with same token — nonce already consumed
      const second = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", token);

      expect(second.status).toBe(403);
      expect(second.body.message).toContain("replay detected");
    });

    it("rejects scope mismatch (vault:list token on notes:* endpoint) -> 403", async () => {
      mockVerify.mockReturnValue(
        validTokenPayload({ sub: "vault:list" })
      );
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "vault-scoped-token");

      expect(res.status).toBe(403);
      expect(res.body.message).toContain("scope mismatch");
    });

    it("rejects invalid token signature -> 403", async () => {
      mockVerify.mockImplementation(() => {
        throw new Error("invalid signature");
      });
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "tampered-token");

      expect(res.status).toBe(403);
      expect(res.body.message).toContain("invalid signature");
    });

    it("rejects expired token -> 403", async () => {
      mockVerify.mockReturnValue(
        validTokenPayload({ exp: Math.floor(Date.now() / 1000) - 30 })
      );
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "expired-token");

      expect(res.status).toBe(403);
      expect(res.body.message).toContain("token expired");
    });

    it("accepts wildcard scope match (notes:list token, notes:* endpoint) -> 200", async () => {
      mockVerify.mockReturnValue(
        validTokenPayload({ sub: "notes:list" })
      );
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "wildcard-token");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("rejects invalid issuer claim -> 403", async () => {
      mockVerify.mockReturnValue(
        validTokenPayload({ iss: "attacker" })
      );
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes")
        .set("x-service-token", "wrong-issuer-token");

      expect(res.status).toBe(403);
      expect(res.body.message).toContain("invalid issuer");
    });
  });

  // ── Protected endpoint: Bearer JWT fallback ────────────────────

  describe("Protected endpoint with Bearer JWT (dualAuth fallback)", () => {
    it("allows access with valid Bearer token -> 200", async () => {
      // jwtTokenVerifier (migrated to better-auth) resolves the session via
      // auth.api.getSession; business_user_id carries the int users.id.
      mockGetSession.mockResolvedValueOnce({
        user: { id: "better-uuid", business_user_id: 1 },
      });

      const res = await request(app)
        .get("/api/v1/notes")
        .set("Authorization", "Bearer valid-user-session-token");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("rejects malformed Bearer token -> 401", async () => {
      const res = await request(app)
        .get("/api/v1/notes")
        .set("Authorization", "Basic credentials");

      expect(res.status).toBe(401);
      // dualAuth explicitly checks for "Bearer " prefix
      expect(res.body.message).toContain("Authentication required");
    });

    it("rejects invalid Bearer session token -> 401", async () => {
      // No valid session resolved (expired/invalid token) -> verifier 401s.
      mockGetSession.mockResolvedValueOnce({ user: null });
      mockQuery.mockResolvedValue({ rows: [] });

      const res = await request(app)
        .get("/api/v1/notes")
        .set("Authorization", "Bearer bad-token");

      expect(res.status).toBe(401);
      expect(res.body.message).toContain("Invalid or expired token");
    });
  });

  // ── Resource ID (rid) enforcement ──────────────────────────────

  describe("Resource ID (rid) enforcement", () => {
    /**
     * GET /api/v1/notes/:id has the middleware chain:
     *   dualAuth("notes:*") -> validateNoteIdParam -> requireRid(...) -> getOne
     *
     * requireRid skips the check if req.tokenRid is falsy.
     * When req.tokenRid is set by dualAuth from the token payload,
     * it must match req.params.id.
     */
    it("skips rid check when token has no rid -> passes", async () => {
      mockVerify.mockReturnValue(validTokenPayload({ rid: undefined }));
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes/5")
        .set("x-service-token", "no-rid-token");

      // No rid in token -> requireRid calls next() immediately
      // The controller returns 404 because getNoteById finds nothing (mock returns [])
      expect(res.status).toBe(404);
    });

    it("matches rid and passes when token rid matches request param", async () => {
      mockVerify.mockReturnValue(validTokenPayload({ rid: "5" }));
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes/5")
        .set("x-service-token", "rid-match-token");

      // rid "5" matches params.id "5" -> requireRid passes
      // getNoteById returns nothing -> 404 from controller, not 403 from rid mismatch
      expect(res.status).toBe(404);
      expect(res.body.message).toContain("not found");
    });

    it("rejects rid mismatch (token rid=5, param=7) -> 403", async () => {
      mockVerify.mockReturnValue(validTokenPayload({ rid: "5" }));
      mockNonceTracking();

      const res = await request(app)
        .get("/api/v1/notes/7")
        .set("x-service-token", "rid-mismatch-token");

      expect(res.status).toBe(403);
      expect(res.body.message).toContain("Resource ID mismatch");
    });
  });
});
