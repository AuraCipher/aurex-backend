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

describe("integration/modules/admin/v1/routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("routes file imports without errors", async () => {
    const adminRouter = await import("../../../../../src/modules/admin/v1/routes");
    expect(adminRouter.default).toBeDefined();
    expect(typeof adminRouter.default).toBe("function");
  });

  it("router has expected route handlers", async () => {
    const adminRouterMod = await import("../../../../../src/modules/admin/v1/routes");
    const router = adminRouterMod.default;
    expect(router.stack).toBeDefined();
    expect(router.stack.length).toBeGreaterThanOrEqual(10);
  });

  it("registers POST /users/:id/unlock behind jwtTokenVerifier + isAdmin + unlockUser", async () => {
    const adminRouterMod = await import("../../../../../src/modules/admin/v1/routes");
    const AdminUserController = await import(
      "../../../../../src/modules/admin/v1/users/AdminUserController"
    );
    const { isAdmin } = await import("../../../../../src/middlewares/isAdminMiddleware");
    const { jwtTokenVerifier } = await import(
      "../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware"
    );
    const router = adminRouterMod.default as any;

    const layer = router.stack.find(
      (l: any) => l?.route?.path === "/users/:id/unlock"
    );
    expect(layer).toBeDefined();
    expect(layer.route.methods.post).toBe(true);

    // Middleware sandwich: [jwtTokenVerifier, isAdmin, unlockUser] in order.
    const handlers = layer.route.stack.map((s: any) => s.handle);
    expect(handlers[0]).toBe(jwtTokenVerifier);
    expect(handlers[1]).toBe(isAdmin);
    expect(handlers[2]).toBe(AdminUserController.unlockUser);
  });
});
