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
    service_auth_secret: "test-service-auth-secret-32bytes!hex",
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

describe("integration/modules/vault/v1/routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("imports vaultEntryRouter without errors", async () => {
    const vaultModule = await import("../../../../../src/modules/vault/v1/routes");
    expect(vaultModule.vaultEntryRouter).toBeDefined();
    expect(typeof vaultModule.vaultEntryRouter).toBe("function");
  });

  it("imports vaultContainerRouter without errors", async () => {
    const vaultModule = await import("../../../../../src/modules/vault/v1/routes");
    expect(vaultModule.vaultContainerRouter).toBeDefined();
    expect(typeof vaultModule.vaultContainerRouter).toBe("function");
  });

  it("vaultEntryRouter has expected route handlers", async () => {
    const vaultModule = await import("../../../../../src/modules/vault/v1/routes");
    expect(vaultModule.vaultEntryRouter.stack.length).toBeGreaterThanOrEqual(10);
  });

  it("vaultContainerRouter has expected route handlers", async () => {
    const vaultModule = await import("../../../../../src/modules/vault/v1/routes");
    expect(vaultModule.vaultContainerRouter.stack.length).toBeGreaterThanOrEqual(8);
  });
});
