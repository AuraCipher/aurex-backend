import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/vpn-detection/proxycheck (ProxyCheck.io v3 provider)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  async function loadProvider(opts: { key?: string } = {}) {
    vi.doMock("../../../../../../../src/shared/config/config", () => ({
      config: { proxycheck_api_key: opts.key ?? "111111-222222-333333-444444" },
    }));
    const mod = await import(
      "../../../../../../../src/modules/auth/microservices/vpn-detection/proxycheck/proxycheckProvider"
    );
    return {
      proxyCheckVpnProvider: mod.proxyCheckVpnProvider,
      getProxyCheckCallCount: mod.getProxyCheckCallCount,
      resetProxyCheckCircuitBreaker: mod.resetProxyCheckCircuitBreaker,
    };
  }

  function v3Body(overrides: { detections?: Record<string, unknown>; status?: string; message?: string } = {}) {
    return {
      status: overrides.status ?? "ok",
      message: overrides.message,
      "37.60.48.2": {
        network: { asn: "AS123", type: "Hosting" },
        detections: overrides.detections ?? { anonymous: false, proxy: false, vpn: false, tor: false, hosting: false, confidence: 0 },
      },
    };
  }

  it("no API key → not-configured result, NO network call, count stays 0", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount } = await loadProvider({ key: "" });
    const result = await proxyCheckVpnProvider.detect("37.60.48.2");
    expect(result).toEqual({ isVpn: false, confidence: 0, source: "none" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getProxyCheckCallCount()).toBe(0);
  });

  it("real request shape: /v3/{ip}?key={KEY}", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({ ok: true, json: async () => v3Body() });
    await proxyCheckVpnProvider.detect("37.60.48.2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toBe(
      "https://proxycheck.io/v3/37.60.48.2?key=111111-222222-333333-444444"
    );
  });

  it("vpn:true → isVpn true, confidence detections.confidence/100, source proxycheck", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          detections: { anonymous: false, proxy: false, vpn: true, tor: false, hosting: false, confidence: 95 },
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0.95,
      source: "proxycheck",
    });
    expect(getProxyCheckCallCount()).toBe(1);
  });

  it("proxy:true (residential proxy the CIDR list can't see) → positive verdict", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          detections: { anonymous: false, proxy: true, vpn: false, tor: false, hosting: false, confidence: 40 },
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0.4,
      source: "proxycheck",
    });
  });

  it("anonymous:true (v3 superset flag covering proxies & VPNs) → positive verdict", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          detections: { anonymous: true, proxy: false, vpn: false, tor: false, hosting: false, confidence: 100 },
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 1,
      source: "proxycheck",
    });
  });

  it("tor:true → positive verdict", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          detections: { anonymous: false, proxy: false, vpn: false, tor: true, hosting: false, confidence: 80 },
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0.8,
      source: "proxycheck",
    });
  });

  it("hosting:true (datacenter) → positive verdict, matching local-list datacenter semantics", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          detections: { anonymous: false, proxy: false, vpn: false, tor: false, hosting: true, confidence: 33 },
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0.33,
      source: "proxycheck",
    });
  });

  it("all-clear detections → valid negative verdict with source proxycheck", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({ ok: true, json: async () => v3Body() });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "proxycheck",
    });
  });

  it("missing/absent confidence → confidence 0", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({ detections: { anonymous: false, proxy: false, vpn: true, tor: false, hosting: false } }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0,
      source: "proxycheck",
    });
  });

  it("status denied (daily quota exhausted) → none + circuit breaker skips next call", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount, resetProxyCheckCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => v3Body({ status: "denied", message: "1,000 Free queries exhausted. Please try the API again tomorrow or purchase a higher paid plan." }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getProxyCheckCallCount()).toBe(1);
    // Breaker hot → second call makes NO network request, count unchanged.
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getProxyCheckCallCount()).toBe(1);
    resetProxyCheckCircuitBreaker();
  });

  it("status warning with quota-allowance message (HTTP 200) → none + breaker", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount, resetProxyCheckCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          status: "warning",
          message: "You have gone over your daily query allowance and a burst token has been consumed.",
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getProxyCheckCallCount()).toBe(1);
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resetProxyCheckCircuitBreaker();
  });

  it("status warning with non-quota message → normal result, no breaker", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount, resetProxyCheckCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () =>
        v3Body({
          status: "warning",
          message: "You are within 10% of your query limit for the day.",
        }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "proxycheck",
    });
    expect(getProxyCheckCallCount()).toBe(1);
    resetProxyCheckCircuitBreaker();
  });

  it("status error (HTTP 400, no valid IP) → none, no breaker", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount, resetProxyCheckCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => v3Body({ status: "error", message: "No valid IP addresses supplied." }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getProxyCheckCallCount()).toBe(1);
    resetProxyCheckCircuitBreaker();
  });

  it("network failure → none, never throws, call still counted", async () => {
    const { proxyCheckVpnProvider, getProxyCheckCallCount } = await loadProvider();
    fetchMock.mockRejectedValue(new Error("socket hang up"));
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getProxyCheckCallCount()).toBe(1);
  });

  it("unparseable body → none, never throws", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({ ok: true, json: async () => { throw new Error("bad json"); } });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });

  it("unknown/undocumented response fields tolerated (real v3 ships detection_history/attack_history)", async () => {
    const { proxyCheckVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "ok",
        "37.60.48.2": {
          network: { asn: "AS123", type: "Hosting" },
          detections: { anonymous: false, proxy: false, vpn: false, tor: false, hosting: true, confidence: 50 },
          detection_history: { anonymous: { delisted: false, listed_until: "2026-08-01T00:00:00Z" } },
          attack_history: { login_attempt: 3 },
          operator: { name: "TestVPN", services: ["datacenter_vpns"] },
        },
      }),
    });
    expect(await proxyCheckVpnProvider.detect("37.60.48.2")).toEqual({
      isVpn: true,
      confidence: 0.5,
      source: "proxycheck",
    });
  });
});
