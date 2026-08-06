import { describe, it, expect, vi } from "vitest";
import type { Request } from "express";

const { mockConfig } = vi.hoisted(() => ({
  mockConfig: { trust_proxy: false as boolean },
}));
vi.mock("../../../../src/shared/config/config", () => ({ config: mockConfig }));

function mockReq(overrides: Record<string, unknown> = {}): Request {
  return {
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
    ip: "127.0.0.1",
    ...overrides,
  } as unknown as Request;
}

describe("shared/device/requestIp", () => {
  it("returns the first X-Forwarded-For entry when trust_proxy is on", async () => {
    mockConfig.trust_proxy = true;
    const { clientIp } = await import("../../../../src/shared/device/requestIp");
    const req = mockReq({ headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientIp(req)).toBe("203.0.113.7");
  });

  it("falls back to the socket peer when XFF is absent but trust_proxy is on", async () => {
    mockConfig.trust_proxy = true;
    const { clientIp } = await import("../../../../src/shared/device/requestIp");
    const req = mockReq({ headers: {} });
    expect(clientIp(req)).toBe("127.0.0.1");
  });

  it("IGNORES X-Forwarded-For entirely when trust_proxy is off", async () => {
    mockConfig.trust_proxy = false;
    const { clientIp } = await import("../../../../src/shared/device/requestIp");
    const req = mockReq({ headers: { "x-forwarded-for": "203.0.113.7" } });
    expect(clientIp(req)).toBe("127.0.0.1");
  });

  it("normalizes IPv6-mapped IPv4 peers", async () => {
    mockConfig.trust_proxy = false;
    const { clientIp } = await import("../../../../src/shared/device/requestIp");
    const req = mockReq({ socket: { remoteAddress: "::ffff:192.168.1.10" } });
    expect(clientIp(req)).toBe("192.168.1.10");
  });

  it("never throws and yields 0.0.0.0 when no peer/ip is present", async () => {
    mockConfig.trust_proxy = false;
    const { clientIp } = await import("../../../../src/shared/device/requestIp");
    const req = mockReq({
      socket: { remoteAddress: undefined },
      ip: undefined,
    });
    expect(clientIp(req)).toBe("0.0.0.0");
  });
});