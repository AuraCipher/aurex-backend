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
    expect(router.stack.length).toBeGreaterThanOrEqual(16);
  });

  it("mints step-up markers on /step-up/request + /step-up/verify (limiter, NO requireAdminStepUp)", async () => {
    const adminRouterMod = await import("../../../../../src/modules/admin/v1/routes");
    const AdminStepUpController = await import(
      "../../../../../src/modules/admin/v1/stepUp/AdminStepUpController"
    );
    const { adminLimiter, adminStepUpLimiter } = await import(
      "../../../../../src/modules/admin/v1/adminRateLimit"
    );
    const { requireAdminStepUp } = await import(
      "../../../../../src/modules/admin/v1/stepUp/requireAdminStepUp"
    );
    const router = adminRouterMod.default as any;

    const requestLayer = router.stack.find(
      (l: any) => l?.route?.path === "/step-up/request"
    );
    expect(requestLayer).toBeDefined();
    expect(requestLayer.route.methods.post).toBe(true);
    const requestHandlers = requestLayer.route.stack.map((s: any) => s.handle);
    expect(requestHandlers).toContain(adminStepUpLimiter);
    expect(requestHandlers[4]).toBe(AdminStepUpController.requestStepUp);
    // The minting routes must NOT require the marker they create.
    expect(requestHandlers).not.toContain(requireAdminStepUp);

    const verifyLayer = router.stack.find(
      (l: any) => l?.route?.path === "/step-up/verify"
    );
    expect(verifyLayer).toBeDefined();
    expect(verifyLayer.route.methods.post).toBe(true);
    const verifyHandlers = verifyLayer.route.stack.map((s: any) => s.handle);
    expect(verifyHandlers).toContain(adminLimiter);
    expect(verifyHandlers).toContain(adminStepUpLimiter);
    expect(verifyHandlers[4]).toBe(AdminStepUpController.verifyStepUp);
    expect(verifyHandlers).not.toContain(requireAdminStepUp);
  });

  it("every admin data route carries adminLimiter AND requireAdminStepUp", async () => {
    const adminRouterMod = await import("../../../../../src/modules/admin/v1/routes");
    const { adminLimiter } = await import(
      "../../../../../src/modules/admin/v1/adminRateLimit"
    );
    const { requireAdminStepUp } = await import(
      "../../../../../src/modules/admin/v1/stepUp/requireAdminStepUp"
    );
    const router = adminRouterMod.default as any;

    const dataPaths = [
      "/stats",
      "/telemetry",
      "/users",
      "/users/:id",
      "/users/:id/unlock",
      "/analytics/registrations",
      "/analytics/voice-verification",
      "/analytics/notes",
      "/analytics/vault",
      "/data/users",
      "/data/chats",
      "/data/chats/:id/messages",
      "/data/vaults",
      "/data/notes",
    ];
    for (const path of dataPaths) {
      const layer = router.stack.find((l: any) => l?.route?.path === path);
      expect(layer).toBeDefined();
      const handlers = layer.route.stack.map((s: any) => s.handle);
      expect(handlers).toContain(adminLimiter);
      expect(handlers).toContain(requireAdminStepUp);
    }
    expect(dataPaths.length).toBe(14);
  });

  it("registers POST /users/:id/unlock behind jwt + isAdmin + adminLimiter + requireAdminStepUp + unlockUser", async () => {
    const adminRouterMod = await import("../../../../../src/modules/admin/v1/routes");
    const AdminUserController = await import(
      "../../../../../src/modules/admin/v1/users/AdminUserController"
    );
    const { isAdmin } = await import("../../../../../src/middlewares/isAdminMiddleware");
    const { jwtTokenVerifier } = await import(
      "../../../../../src/modules/auth/v1/signIn/jwtTokenVerifierMiddleware"
    );
    const { adminLimiter } = await import(
      "../../../../../src/modules/admin/v1/adminRateLimit"
    );
    const { requireAdminStepUp } = await import(
      "../../../../../src/modules/admin/v1/stepUp/requireAdminStepUp"
    );
    const router = adminRouterMod.default as any;

    const layer = router.stack.find(
      (l: any) => l?.route?.path === "/users/:id/unlock"
    );
    expect(layer).toBeDefined();
    expect(layer.route.methods.post).toBe(true);

    // L7/L9 middleware sandwich: every admin data route is
    // [jwtTokenVerifier, isAdmin, adminLimiter, requireAdminStepUp, handler].
    const handlers = layer.route.stack.map((s: any) => s.handle);
    expect(handlers[0]).toBe(jwtTokenVerifier);
    expect(handlers[1]).toBe(isAdmin);
    expect(handlers[2]).toBe(adminLimiter);
    expect(handlers[3]).toBe(requireAdminStepUp);
    expect(handlers[4]).toBe(AdminUserController.unlockUser);
  });
});
