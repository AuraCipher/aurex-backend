import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/vpn-detection (hybrid detector)", () => {
  let localDetect: ReturnType<typeof vi.fn>;
  let proxyCheckDetect: ReturnType<typeof vi.fn>;
  let abstractDetect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    localDetect = vi.fn();
    proxyCheckDetect = vi.fn();
    abstractDetect = vi.fn();
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/vpn-detection/local-list/localListProvider",
      () => ({ localListVpnProvider: { detect: localDetect } })
    );
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/vpn-detection/proxycheck/proxycheckProvider",
      () => ({ proxyCheckVpnProvider: { detect: proxyCheckDetect } })
    );
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/vpn-detection/abstract-api/abstractApiProvider",
      () => ({ abstractApiVpnProvider: { detect: abstractDetect } })
    );
  });

  async function loadHybrid() {
    const mod = await import(
      "../../../../../../src/modules/auth/microservices/vpn-detection"
    );
    return mod.vpnDetector;
  }

  it("local hit short-circuits — NO API provider invoked at all", async () => {
    localDetect.mockResolvedValue({ isVpn: true, confidence: 1.0, source: "local-list" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("192.0.2.5", null)).toEqual({
      isVpn: true,
      confidence: 1.0,
      source: "local-list",
    });
    expect(proxyCheckDetect).not.toHaveBeenCalled();
    expect(abstractDetect).not.toHaveBeenCalled();
  });

  it("local miss + ProxyCheck succeeds (positive) → proxycheck result, Abstract NEVER called", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    proxyCheckDetect.mockResolvedValue({ isVpn: true, confidence: 0.95, source: "proxycheck" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("37.60.48.2", null)).toEqual({
      isVpn: true,
      confidence: 0.95,
      source: "proxycheck",
    });
    expect(proxyCheckDetect).toHaveBeenCalledWith("37.60.48.2");
    expect(abstractDetect).not.toHaveBeenCalled();
  });

  it("local miss + ProxyCheck succeeds (valid negative) → proxycheck result returned, Abstract NOT called", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    proxyCheckDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "proxycheck" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("8.8.8.8", null)).toEqual({
      isVpn: false,
      confidence: 0,
      source: "proxycheck",
    });
    expect(abstractDetect).not.toHaveBeenCalled();
  });

  it("local miss + ProxyCheck unavailable (none) + Abstract succeeds → abstract result", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    proxyCheckDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    abstractDetect.mockResolvedValue({ isVpn: true, confidence: 1, source: "abstract-api" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("166.171.248.255", null)).toEqual({
      isVpn: true,
      confidence: 1,
      source: "abstract-api",
    });
    expect(abstractDetect).toHaveBeenCalledWith("166.171.248.255");
  });

  it("all three fail / unavailable → clean degrade to none, never throws", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    proxyCheckDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    abstractDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("8.8.8.8", "13335")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });

  it("passes the ASN signal through to the local provider only", async () => {
    localDetect.mockResolvedValue({ isVpn: true, confidence: 0.9, source: "local-list" });
    const vpnDetector = await loadHybrid();
    await vpnDetector.detect("8.8.8.8", "13335");
    expect(localDetect).toHaveBeenCalledWith("8.8.8.8", "13335");
    expect(proxyCheckDetect).not.toHaveBeenCalled();
    expect(abstractDetect).not.toHaveBeenCalled();
  });
});
