import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/vpn-detection/abstract-api (Abstract API provider)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  async function loadProvider(opts: { key?: string } = {}) {
    vi.doMock("../../../../../../../src/shared/config/config", () => ({
      config: { abstract_ip_api_key: opts.key ?? "abc123def456" },
    }));
    const mod = await import(
      "../../../../../../../src/modules/auth/microservices/vpn-detection/abstract-api/abstractApiProvider"
    );
    return {
      abstractApiVpnProvider: mod.abstractApiVpnProvider,
      getAbstractApiCallCount: mod.getAbstractApiCallCount,
      resetAbstractApiCircuitBreaker: mod.resetAbstractApiCircuitBreaker,
    };
  }

  it("no API key → not-configured result, NO network call, count stays 0", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount } = await loadProvider({ key: "" });
    const result = await abstractApiVpnProvider.detect("166.171.248.255");
    expect(result).toEqual({ isVpn: false, confidence: 0, source: "none" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getAbstractApiCallCount()).toBe(0);
  });

  it("real request shape: ip-intelligence.abstractapi.com/v1/?api_key=..&ip_address=..", async () => {
    const { abstractApiVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        ip_address: "166.171.248.255",
        security: { is_vpn: false, is_proxy: false, is_tor: false },
      }),
    });
    await abstractApiVpnProvider.detect("166.171.248.255");
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toBe(
      "https://ip-intelligence.abstractapi.com/v1/?api_key=abc123def456&ip_address=166.171.248.255"
    );
  });

  it("security.is_vpn:true → isVpn true, confidence 1, source abstract-api", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        ip_address: "166.171.248.255",
        security: { is_vpn: true, is_proxy: false, is_tor: false },
      }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: true,
      confidence: 1,
      source: "abstract-api",
    });
    expect(getAbstractApiCallCount()).toBe(1);
  });

  it("security.is_proxy:true → isVpn true (proxy counts as untrusted traffic)", async () => {
    const { abstractApiVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        ip_address: "166.171.248.255",
        security: { is_vpn: false, is_proxy: true, is_tor: false },
      }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: true,
      confidence: 1,
      source: "abstract-api",
    });
  });

  it("security.is_tor:true → isVpn true", async () => {
    const { abstractApiVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        ip_address: "166.171.248.255",
        security: { is_vpn: false, is_proxy: false, is_tor: true },
      }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: true,
      confidence: 1,
      source: "abstract-api",
    });
  });

  it("security all false → valid negative, confidence 0", async () => {
    const { abstractApiVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        ip_address: "166.171.248.255",
        security: { is_vpn: false, is_proxy: false, is_tor: false },
      }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "abstract-api",
    });
  });

  it("HTTP 422 quota reached → none + circuit breaker skips next call", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount, resetAbstractApiCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 422,
      json: async () => ({ error: { code: "USAGE_EXCEEDED", message: "insufficient API credits" } }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getAbstractApiCallCount()).toBe(1);
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAbstractApiCallCount()).toBe(1);
    resetAbstractApiCircuitBreaker();
  });

  it("HTTP 429 rate limit → none + circuit breaker", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount, resetAbstractApiCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 429,
      json: async () => ({ error: { code: "RATE_LIMIT" } }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getAbstractApiCallCount()).toBe(1);
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resetAbstractApiCircuitBreaker();
  });

  it("HTTP 401 invalid key → none, no breaker", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount, resetAbstractApiCircuitBreaker } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 401,
      ok: false,
      json: async () => ({ error: { code: "invalid_api_key" } }),
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getAbstractApiCallCount()).toBe(1);
    resetAbstractApiCircuitBreaker();
  });

  it("HTTP 503 / network failure → none, never throws, call still counted", async () => {
    const { abstractApiVpnProvider, getAbstractApiCallCount } = await loadProvider();
    fetchMock.mockResolvedValueOnce({ status: 503, json: async () => ({}) });
    fetchMock.mockRejectedValueOnce(new Error("ECONNRESET"));
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getAbstractApiCallCount()).toBe(2);
  });

  it("unparseable body → none, never throws", async () => {
    const { abstractApiVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({ status: 200, json: async () => { throw new Error("bad json"); } });
    expect(await abstractApiVpnProvider.detect("166.171.248.255")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });
});
