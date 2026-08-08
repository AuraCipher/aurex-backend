import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    port: "9000",
    database_url: "postgresql://test:test@localhost:15432/aurex_test",
    nodeEnv: "test",
    jwt_secret: "test-jwt-secret-for-testing-only",
    vault_encryption_key: "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    ai_service_url: "http://localhost:18000",
    service_auth_token_expiry_sec: 60,
    internal_api_key: "test-internal-api-key",
    cors_origin: "http://localhost:3000",
    audit_log_dir: "./logs/test-audit",
    cert_dir: "./certs",
    nonce_cleanup_interval: 300000,
    service_auth_private_key_path: "./certs/service-auth-private.pem",
    service_auth_public_key_path: "./certs/service-auth-public.pem",
  },
}));

describe("integration/modules/auth/v1/routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("routes file imports without errors", async () => {
    const authRouter = await import("../../../../../src/modules/auth/v1/routes");
    expect(authRouter.default).toBeDefined();
    expect(typeof authRouter.default).toBe("function");
  });

  it("router has expected route handlers", async () => {
    const authRouterMod = await import("../../../../../src/modules/auth/v1/routes");
    const router = authRouterMod.default;
    expect(router.stack).toBeDefined();
    expect(router.stack.length).toBeGreaterThanOrEqual(5);
  });

  it("registers the self-service recovery routes (request / validate / consume)", async () => {
    const authRouterMod = await import("../../../../../src/modules/auth/v1/routes");
    const router = authRouterMod.default as any;

    const paths = router.stack
      .map((l: any) => l?.route?.path)
      .filter((p: unknown) => typeof p === "string");
    expect(paths).toContain("/recover/request");
    expect(paths).toContain("/recover/validate");
    expect(paths).toContain("/recover/consume");

    const requestLayer = router.stack.find(
      (l: any) => l?.route?.path === "/recover/request"
    );
    const consumeLayer = router.stack.find(
      (l: any) => l?.route?.path === "/recover/consume"
    );
    // POST verbs only.
    expect(requestLayer.route.methods.post).toBe(true);
    expect(consumeLayer.route.methods.get).toBeUndefined();
    expect(requestLayer.route.methods.get).toBeUndefined();
    expect(authRouterMod.default).toBeDefined();
  });

  it("gates recover/request with the per-IP + per-account limiters", async () => {
    const authRouterMod = await import("../../../../../src/modules/auth/v1/routes");
    const { recoverLimiter, recoverAccountLimiter } = await import(
      "../../../../../src/modules/auth/v1/authRateLimit"
    );
    const requestLayer = authRouterMod.default.stack.find(
      (l: any) => l?.route?.path === "/recover/request"
    );
    const handlers = requestLayer.route.stack.map((s: any) => s.handle);
    expect(handlers[0]).toBe(recoverLimiter);
    expect(handlers[1]).toBe(recoverAccountLimiter);
  });
});
