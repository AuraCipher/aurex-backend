import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * The gate reads a FROZEN config object built at module load, so every scenario
 * has to reset the module registry and re-import after mutating process.env.
 */
const ENV_KEYS = [
  "NODE_ENV",
  "JWT_SECRET",
  "COOKIE_SECRET",
  "INTERNAL_API_KEY",
  "VAULT_ENCRYPTION_KEY",
  "TRUST_PROXY",
  "EMAIL_DELIVERY_MODE",
  "SMTP_HOST",
  "SMTP_USER",
  "SMS_DELIVERY_MODE",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
  "GEOIP_MMDB_PATH",
  "LOGIN_DEVICE_MEMORY_ENABLED",
  "BACKEND_PUBLIC_BASE_URL",
  "SESSION_TTL_DAYS",
  "SESSION_ABSOLUTE_MAX_DAYS",
] as const;

const STRONG_SECRET = "9f3c1a7be5d24086bb51ce0742af9d38c6b04e17a92f5d83c1046eb7529af0b1";

let saved: Record<string, string | undefined>;

/** A configuration that passes every check, so each test can break exactly one thing. */
function applyCleanProductionEnv(): void {
  process.env.NODE_ENV = "production";
  process.env.JWT_SECRET = STRONG_SECRET;
  process.env.COOKIE_SECRET = STRONG_SECRET;
  process.env.INTERNAL_API_KEY = STRONG_SECRET;
  process.env.VAULT_ENCRYPTION_KEY = STRONG_SECRET;
  process.env.TRUST_PROXY = "1";
  process.env.EMAIL_DELIVERY_MODE = "smtp";
  process.env.SMTP_HOST = "smtp.example.net";
  process.env.SMTP_USER = "aurex";
  process.env.SMS_DELIVERY_MODE = "twilio";
  process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
  process.env.TWILIO_AUTH_TOKEN = "twilio-auth-token-value";
  process.env.TWILIO_FROM_NUMBER = "+15555550100";
  process.env.GEOIP_MMDB_PATH = "./certs/GeoLite2-City.mmdb";
  process.env.LOGIN_DEVICE_MEMORY_ENABLED = "1";
  process.env.BACKEND_PUBLIC_BASE_URL = "https://api.aurex.example";
  delete process.env.SESSION_TTL_DAYS;
  delete process.env.SESSION_ABSOLUTE_MAX_DAYS;
}

async function loadGate() {
  vi.resetModules();
  return import("../../../../src/shared/config/productionGate");
}

async function errorsFor(mutate: () => void): Promise<string[]> {
  applyCleanProductionEnv();
  mutate();
  const { collectProductionConfigErrors } = await loadGate();
  return collectProductionConfigErrors();
}

describe("shared/config/productionGate", () => {
  beforeEach(() => {
    saved = {};
    for (const key of ENV_KEYS) saved[key] = process.env[key];
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    vi.resetModules();
  });

  it("is a no-op outside production even with a deliberately broken config", async () => {
    process.env.NODE_ENV = "development";
    process.env.JWT_SECRET = "short";
    process.env.EMAIL_DELIVERY_MODE = "console";
    delete process.env.TRUST_PROXY;

    const { collectProductionConfigErrors, assertProductionConfig } = await loadGate();
    expect(collectProductionConfigErrors()).toEqual([]);
    expect(() => assertProductionConfig()).not.toThrow();
  });

  it("passes a fully valid production configuration", async () => {
    const errors = await errorsFor(() => {});
    expect(errors).toEqual([]);
  });

  it("assertProductionConfig throws and lists every problem at once", async () => {
    applyCleanProductionEnv();
    process.env.JWT_SECRET = "tooshort";
    // Empty string (not delete): dotenv never overwrites an existing var, so
    // this stays unset for the gate instead of being re-injected from .env.
    process.env.TRUST_PROXY = "";
    process.env.EMAIL_DELIVERY_MODE = "console";

    const { assertProductionConfig } = await loadGate();
    let message = "";
    try {
      assertProductionConfig();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }

    expect(message).toContain("REFUSING TO START IN PRODUCTION");
    expect(message).toContain("JWT_SECRET");
    expect(message).toContain("TRUST_PROXY");
    expect(message).toContain("EMAIL_DELIVERY_MODE");
  });

  // ── Condition 1: secret length ─────────────────────────────────────────────
  it("blocks a JWT secret below 256 bits", async () => {
    const errors = await errorsFor(() => {
      // 31 bytes — one short of the floor.
      process.env.JWT_SECRET = "a".repeat(31);
    });
    expect(errors.some((e) => e.includes("JWT_SECRET") && e.includes("31 bytes"))).toBe(true);
  });

  it("accepts a secret exactly at the 256-bit floor", async () => {
    const errors = await errorsFor(() => {
      process.env.JWT_SECRET = "a".repeat(32);
    });
    expect(errors).toEqual([]);
  });

  it("ignores COOKIE_SECRET when it is not set at all (optional)", async () => {
    const errors = await errorsFor(() => {
      delete process.env.COOKIE_SECRET;
    });
    expect(errors).toEqual([]);
  });

  // ── Condition 2: known-default / dev values ────────────────────────────────
  it("blocks the known-default INTERNAL_API_KEY", async () => {
    const errors = await errorsFor(() => {
      process.env.INTERNAL_API_KEY = "dev-internal-key";
    });
    expect(errors.some((e) => e.includes("INTERNAL_API_KEY") && e.includes("known-default"))).toBe(true);
  });

  it("blocks the test-harness JWT secret", async () => {
    const errors = await errorsFor(() => {
      process.env.JWT_SECRET = "test-jwt-secret-for-testing-only";
    });
    expect(errors.some((e) => e.includes("JWT_SECRET"))).toBe(true);
  });

  it("blocks the documented example VAULT_ENCRYPTION_KEY", async () => {
    const errors = await errorsFor(() => {
      process.env.VAULT_ENCRYPTION_KEY =
        "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd";
    });
    expect(errors.some((e) => e.includes("VAULT_ENCRYPTION_KEY"))).toBe(true);
  });

  it("recognises placeholder markers regardless of case", async () => {
    const { isKnownDefaultSecret } = await loadGate();
    expect(isKnownDefaultSecret("CHANGEME")).toBe(true);
    expect(isKnownDefaultSecret("aurex-DEV-secret-value-that-is-long-enough")).toBe(true);
    expect(isKnownDefaultSecret("my-placeholder-key")).toBe(true);
    expect(isKnownDefaultSecret(STRONG_SECRET)).toBe(false);
    expect(isKnownDefaultSecret("")).toBe(false);
  });

  // ── Condition 3: TRUST_PROXY must be explicit ─────────────────────────────
  it("blocks an unset TRUST_PROXY", async () => {
    const errors = await errorsFor(() => {
      // Empty string (not delete): dotenv never overwrites an existing var, so
      // this stays unset for the gate instead of being re-injected from .env.
      process.env.TRUST_PROXY = "";
    });
    expect(errors.some((e) => e.includes("TRUST_PROXY is not set"))).toBe(true);
  });

  it("blocks a blank TRUST_PROXY", async () => {
    const errors = await errorsFor(() => {
      process.env.TRUST_PROXY = "   ";
    });
    expect(errors.some((e) => e.includes("TRUST_PROXY is not set"))).toBe(true);
  });

  it("blocks a TRUST_PROXY value that is neither 0 nor 1", async () => {
    const errors = await errorsFor(() => {
      process.env.TRUST_PROXY = "true";
    });
    expect(errors.some((e) => e.includes('TRUST_PROXY must be exactly "0" or "1"'))).toBe(true);
  });

  it("accepts an explicit TRUST_PROXY=0", async () => {
    const errors = await errorsFor(() => {
      process.env.TRUST_PROXY = "0";
    });
    expect(errors).toEqual([]);
  });

  // ── Condition 4: delivery modes / GeoIP ───────────────────────────────────
  it("blocks console email delivery", async () => {
    const errors = await errorsFor(() => {
      process.env.EMAIL_DELIVERY_MODE = "console";
    });
    expect(errors.some((e) => e.includes("EMAIL_DELIVERY_MODE"))).toBe(true);
  });

  it("blocks smtp mode with no SMTP credentials", async () => {
    const errors = await errorsFor(() => {
      delete process.env.SMTP_HOST;
    });
    expect(errors.some((e) => e.includes("SMTP_HOST"))).toBe(true);
  });

  it("blocks console SMS delivery", async () => {
    const errors = await errorsFor(() => {
      process.env.SMS_DELIVERY_MODE = "console";
    });
    expect(errors.some((e) => e.includes("SMS_DELIVERY_MODE"))).toBe(true);
  });

  it("blocks twilio mode with incomplete Twilio credentials", async () => {
    const errors = await errorsFor(() => {
      delete process.env.TWILIO_AUTH_TOKEN;
    });
    expect(errors.some((e) => e.includes("TWILIO_"))).toBe(true);
  });

  it("blocks a localhost BACKEND_PUBLIC_BASE_URL", async () => {
    const errors = await errorsFor(() => {
      process.env.BACKEND_PUBLIC_BASE_URL = "http://localhost:9000";
    });
    expect(errors.some((e) => e.includes("BACKEND_PUBLIC_BASE_URL"))).toBe(true);
  });

  it("blocks a missing GeoIP database while device memory is enabled", async () => {
    const errors = await errorsFor(() => {
      process.env.GEOIP_MMDB_PATH = "";
    });
    expect(errors.some((e) => e.includes("GEOIP_MMDB_PATH"))).toBe(true);
  });

  it("only warns about a missing GeoIP database when device memory is explicitly disabled", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const errors = await errorsFor(() => {
        process.env.GEOIP_MMDB_PATH = "";
        process.env.LOGIN_DEVICE_MEMORY_ENABLED = "0";
      });
      expect(errors).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("GEOIP_MMDB_PATH is unset"));
    } finally {
      warn.mockRestore();
    }
  });

  // ── Condition 5: session ceiling sanity ───────────────────────────────────
  it("blocks an absolute session ceiling shorter than the idle window", async () => {
    const errors = await errorsFor(() => {
      process.env.SESSION_TTL_DAYS = "14";
      process.env.SESSION_ABSOLUTE_MAX_DAYS = "7";
    });
    expect(errors.some((e) => e.includes("SESSION_ABSOLUTE_MAX_DAYS"))).toBe(true);
  });
});
