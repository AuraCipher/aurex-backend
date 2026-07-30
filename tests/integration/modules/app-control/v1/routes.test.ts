import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    port: "9000",
    nodeEnv: "test",
    jwt_secret: "test-jwt-secret-for-testing-only",
    vault_encryption_key: "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    ai_service_url: "http://localhost:18000",
    service_auth_secret: "test-service-auth-secret-32bytes!hex",
    database_url: "postgresql://test:test@localhost:15432/aurex_test",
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

describe("integration/modules/app-control/v1/routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("routes file imports without errors", async () => {
    const appControlRouter = await import("../../../../../src/modules/app-control/v1/routes");
    expect(appControlRouter.default).toBeDefined();
    expect(typeof appControlRouter.default).toBe("function");
  });

  it("router has expected route handlers", async () => {
    const appControlRouterMod = await import("../../../../../src/modules/app-control/v1/routes");
    const router = appControlRouterMod.default;
    expect(router.stack).toBeDefined();
    expect(router.stack.length).toBeGreaterThanOrEqual(2);
  });
});
