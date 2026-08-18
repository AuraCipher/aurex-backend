import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/vpn-detection (hybrid detector)", () => {
  let localDetect: ReturnType<typeof vi.fn>;
  let ipqsDetect: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    localDetect = vi.fn();
    ipqsDetect = vi.fn();
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/vpn-detection/local-list/localListProvider",
      () => ({ localListVpnProvider: { detect: localDetect } })
    );
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/vpn-detection/ipqs/ipqsProvider",
      () => ({ ipqsVpnProvider: { detect: ipqsDetect } })
    );
  });

  async function loadHybrid() {
    const mod = await import(
      "../../../../../../src/modules/auth/microservices/vpn-detection"
    );
    return mod.vpnDetector;
  }

  it("local hit short-circuits — ipqs NEVER invoked", async () => {
    localDetect.mockResolvedValue({ isVpn: true, confidence: 1.0, source: "local-list" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("192.0.2.5", null)).toEqual({
      isVpn: true,
      confidence: 1.0,
      source: "local-list",
    });
    expect(ipqsDetect).not.toHaveBeenCalled();
  });

  it("local miss + ipqs configured → ipqs fallback invoked, result returned", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    ipqsDetect.mockResolvedValue({ isVpn: true, confidence: 0.95, source: "ipqs" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("8.8.8.8", null)).toEqual({
      isVpn: true,
      confidence: 0.95,
      source: "ipqs",
    });
    expect(ipqsDetect).toHaveBeenCalledWith("8.8.8.8");
  });

  it("local miss + ipqs unconfigured (self-degrade) → none, no ipqs result", async () => {
    localDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    ipqsDetect.mockResolvedValue({ isVpn: false, confidence: 0, source: "none" });
    const vpnDetector = await loadHybrid();
    expect(await vpnDetector.detect("8.8.8.8", "13335")).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });

  it("passes the ASN signal through to the local provider", async () => {
    localDetect.mockResolvedValue({ isVpn: true, confidence: 0.9, source: "local-list" });
    const vpnDetector = await loadHybrid();
    await vpnDetector.detect("8.8.8.8", "13335");
    expect(localDetect).toHaveBeenCalledWith("8.8.8.8", "13335");
    expect(ipqsDetect).not.toHaveBeenCalled();
  });
});