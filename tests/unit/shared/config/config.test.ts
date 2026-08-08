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

    it("INTERNAL_API_KEY is REQUIRED (throws when unset, no default fallback)", async () => {
      const { getRequiredEnv } = await import("../../../../src/shared/config/config");
      const previous = process.env.INTERNAL_API_KEY;
      delete process.env.INTERNAL_API_KEY;
      try {
        expect(() => getRequiredEnv("INTERNAL_API_KEY")).toThrow(
          "Missing required environment variable: INTERNAL_API_KEY"
        );
      } finally {
        process.env.INTERNAL_API_KEY = previous;
      }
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

    it("mtls_internal_port defaults to 9443", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.mtls_internal_port).toBe(9443);
    });

    it("internal_api_key is read from env (no dev fallback)", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.internal_api_key).toBe("dev-internal-key");
    });

    it("internal_ip_allowlist defaults to loopback addresses", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.internal_ip_allowlist).toBeInstanceOf(Set);
      expect(config.internal_ip_allowlist.has("127.0.0.1")).toBe(true);
      expect(config.internal_ip_allowlist.has("::1")).toBe(true);
      expect(config.internal_ip_allowlist.has("::ffff:127.0.0.1")).toBe(true);
    });

    it("internal_token_rate_limit_max defaults to 60 per window", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.internal_token_rate_limit_max).toBe(60);
      expect(config.internal_token_rate_limit_window_ms).toBe(60000);
    });

    it("recovery_ttl_minutes defaults to 45", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.recovery_ttl_minutes).toBe(45);
    });

    it("session lifetime is explicit: 7d sliding window, refreshed at most daily", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.session_ttl_seconds).toBe(7 * 86400);
      expect(config.session_update_age_seconds).toBe(24 * 3600);
    });

    it("session absolute ceiling defaults to 30d and exceeds the sliding window", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.session_absolute_max_seconds).toBe(30 * 86400);
      expect(config.session_absolute_max_seconds).toBeGreaterThan(config.session_ttl_seconds);
    });

    it("orphan cleanup defaults to hourly with a 24h retention grace", async () => {
      const { config } = await import("../../../../src/shared/config/config");
      expect(config.orphan_cleanup_interval).toBe(3600000);
      expect(config.orphan_retention_hours).toBe(24);
    });

  });
});
