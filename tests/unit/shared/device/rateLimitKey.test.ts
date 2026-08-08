import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Request } from "express";

describe("shared/device/rateLimitKey", () => {
  const savedTrustProxy = process.env.TRUST_PROXY;

  beforeEach(() => {
    process.env.TRUST_PROXY = "1";
    vi.resetModules();
  });

  afterEach(() => {
    if (savedTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = savedTrustProxy;
    vi.resetModules();
  });

  function reqWith(ip: string): Request {
    return {
      headers: { "x-forwarded-for": ip },
      socket: { remoteAddress: "127.0.0.1" },
      ip: "127.0.0.1",
    } as unknown as Request;
  }

  it("passes IPv4 addresses through unchanged", async () => {
    const { clientIpKey } = await import("../../../../src/shared/device/rateLimitKey");
    expect(clientIpKey(reqWith("203.0.113.50"))).toBe("203.0.113.50");
  });

  it("groups two IPv6 addresses from the same /56 into one rate-limit bucket", async () => {
    const { clientIpKey } = await import("../../../../src/shared/device/rateLimitKey");
    // Same /56 (first 56 bits), different host bits inside that subnet.
    // 2001:db8:abcd:11xx share the /56 2001:db8:abcd:1100::/56.
    const a = clientIpKey(reqWith("2001:db8:abcd:1101::1"));
    const b = clientIpKey(reqWith("2001:db8:abcd:11ff::99"));
    expect(a).toBe(b);
    expect(a).toContain("/56");
  });

  it("keeps two IPv6 addresses from DIFFERENT /56s in separate buckets", async () => {
    const { clientIpKey } = await import("../../../../src/shared/device/rateLimitKey");
    const a = clientIpKey(reqWith("2001:db8:aaaa:1111::1"));
    const b = clientIpKey(reqWith("2001:db8:bbbb:1111::1"));
    expect(a).not.toBe(b);
  });
});
