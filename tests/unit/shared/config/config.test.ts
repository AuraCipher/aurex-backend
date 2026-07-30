import { describe, it, expect } from "vitest";

describe("shared/config/config", () => {
  describe("getRequiredEnv", () => {
    it("returns value when env var exists", async () => {
      const { getRequiredEnv } = await import("../../../../src/shared/config/config");
      const result = getRequiredEnv("JWT_SECRET");
      expect(result).toBe("test-jwt-secret-for-testing-only");
    });

    it("throws when env var missing", async () => {
      const { getRequiredEnv } = await import("../../../../src/shared/config/config");
      expect(() => getRequiredEnv("NONEXISTENT_VAR_XYZ")).toThrow(
        "Missing required environment variable: NONEXISTENT_VAR_XYZ"
      );
    });
  });

  describe("config object", () => {
    it("is frozen", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(Object.isFrozen(config)).toBe(true);
    });

    it("port defaults to 9000", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.port).toBe("9000");
    });

    it("nodeEnv is test", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.nodeEnv).toBe("test");
    });

    it("database_url is set", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.database_url).toBe(
        "postgresql://test:test@localhost:15432/aurex_test"
      );
    });

    it("jwt_secret is set", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.jwt_secret).toBe("test-jwt-secret-for-testing-only");
    });

    it("ai_service_url is set", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.ai_service_url).toBe("http://localhost:18000");
    });

    it("vault_encryption_key is set", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.vault_encryption_key).toBeDefined();
      expect(config.vault_encryption_key.length).toBe(64);
    });

    it("service_auth_secret is set", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.service_auth_secret).toBe(
        "test-service-auth-secret-32bytes!hex"
      );
    });
  });
});
