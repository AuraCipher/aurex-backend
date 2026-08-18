import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/vpn-detection/ipqs (IPQS provider)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  async function loadProvider(opts: { key?: string } = {}) {
    vi.doMock("../../../../../../src/shared/config/config", () => ({
      config: { ipqs_api_key: opts.key ?? "test-key" },
    }));
    const mod = await import(
      "../../../../../../src/modules/auth/microservices/vpn-detection/ipqs/ipqsProvider"
    );
    return { ipqsVpnProvider: mod.ipqsVpnProvider, getIpqsCallCount: mod.getIpqsCallCount };
  }

  it("no API key → not-configured result, NO network call, count stays 0", async () => {
    const { ipqsVpnProvider, getIpqsCallCount } = await loadProvider({ key: "" });
    const result = await ipqsVpnProvider.detect("8.8.8.8");
    expect(result).toEqual({ isVpn: false, confidence: 0, source: "none" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getIpqsCallCount()).toBe(0);
  });

  it("real request shape: /api/json/{key}/{ip}?strictness=1", async () => {
    const { ipqsVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      json: async () => ({ success: true, vpn: true, fraud_score: 95 }),
    });
    await ipqsVpnProvider.detect("8.8.8.8");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain("https://ipqualityscore.com/api/json/ip/test-key/8.8.8.8");
    expect(url).toContain("strictness=1");
  });

  it("vpn:true maps to isVpn true, confidence fraud_score/100, source ipqs, count increments", async () => {
    const { ipqsVpnProvider, getIpqsCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      json: async () => ({ success: true, vpn: true, proxy: false, tor: false, active_vpn: false, active_tor: false, fraud_score: 95 }),
    });
    expect(await ipqsVpnProvider.detect("8.8.8.8")).toEqual({
      isVpn: true,
      confidence: 0.95,
      source: "ipqs",
    });
    expect(getIpqsCallCount()).toBe(1);
  });

  it("residential proxy (proxy:true) → positive verdict (what the CIDR list can't see)", async () => {
    const { ipqsVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      json: async () => ({ success: true, proxy: true, vpn: false, tor: false, active_vpn: false, active_tor: false, fraud_score: 40 }),
    });
    expect(await ipqsVpnProvider.detect("1.2.3.4")).toEqual({
      isVpn: true,
      confidence: 0.4,
      source: "ipqs",
    });
  });

  it("success:false (e.g. insufficient credits) → none, never throws, call still counted", async () => {
    const { ipqsVpnProvider, getIpqsCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      json: async () => ({ success: false, message: "You have insufficient credits" }),
    });
    expect(await ipqsVpnProvider.detect("8.8.8.8")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getIpqsCallCount()).toBe(1);
  });

  it("network failure → none, never throws", async () => {
    const { ipqsVpnProvider, getIpqsCallCount } = await loadProvider();
    fetchMock.mockRejectedValue(new Error("socket hang up"));
    expect(await ipqsVpnProvider.detect("8.8.8.8")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
    expect(getIpqsCallCount()).toBe(1);
  });

  it("unparseable body → none, never throws", async () => {
    const { ipqsVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({ json: async () => { throw new Error("bad json"); } });
    expect(await ipqsVpnProvider.detect("8.8.8.8")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });

  it("missing fraud_score → confidence 0", async () => {
    const { ipqsVpnProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      json: async () => ({ success: true, vpn: true, fraud_score: undefined }),
    });
    expect(await ipqsVpnProvider.detect("8.8.8.8")).toEqual({
      isVpn: true,
      confidence: 0,
      source: "ipqs",
    });
  });
});