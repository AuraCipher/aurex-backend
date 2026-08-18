import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import path from "path";
import fs from "fs/promises";
import os from "os";

describe("modules/auth/microservices/vpn-detection/local-list (Prompt-8 logic, wrapped)", () => {
  let fixtureDir: string;
  let fixturePath: string;

  beforeEach(async () => {
    vi.resetModules();
    fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), "aurex-vpn-"));
    fixturePath = path.join(fixtureDir, "datacenter.txt");
    await fs.writeFile(
      fixturePath,
      ["192.0.2.0/24", "10.10.0.0/16", "203.0.113.128/25", "# comment", "not-a-cidr"].join(
        "\n"
      ),
      "utf8"
    );
  });

  afterEach(async () => {
    await fs.rm(fixtureDir, { recursive: true, force: true });
  });

  async function loadService(opts: {
    datacenter?: string;
    vpnOnly?: string;
    asns?: string;
  } = {}) {
    vi.resetModules();
    vi.doMock("../../../../../../src/shared/config/config", () => ({
      config: {
        vpn_datacenter_list_path: opts.datacenter,
        vpn_only_list_path: opts.vpnOnly,
        vpn_known_asns: new Set(
          (opts.asns || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        ),
      },
    }));
    return import("../../../../../../src/modules/auth/microservices/vpn-detection/local-list/localListProvider");
  }

  it("vpnEnabled false when no path", async () => {
    const { vpnEnabled } = await loadService({});
    expect(vpnEnabled()).toBe(false);
  });

  it("vpnEnabled true when datacenter path set", async () => {
    const { vpnEnabled } = await loadService({ datacenter: fixturePath });
    expect(vpnEnabled()).toBe(true);
  });

  it("detects IPs inside fixture ranges", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("192.0.2.5", null)).toEqual({
      detected: true,
      source: "cidr",
    });
    expect(await checkVpnIp("10.10.128.1", null)).toEqual({
      detected: true,
      source: "cidr",
    });
    expect(await checkVpnIp("203.0.113.200", null)).toEqual({
      detected: true,
      source: "cidr",
    });
  });

  it("returns false for IPs outside ranges when list loaded", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("192.0.3.1", null)).toEqual({
      detected: false,
      source: "cidr",
    });
    expect(await checkVpnIp("10.11.0.1", null)).toEqual({
      detected: false,
      source: "cidr",
    });
    expect(await checkVpnIp("203.0.113.0", null)).toEqual({
      detected: false,
      source: "cidr",
    });
  });

  it("handles IPv4-mapped IPv6", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("::ffff:192.0.2.5", null)).toEqual({
      detected: true,
      source: "cidr",
    });
  });

  it("pure IPv6 → null", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("2001:db8::1", null)).toEqual({
      detected: null,
      source: null,
    });
  });

  it("empty and 0.0.0.0 → null", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("", null)).toEqual({ detected: null, source: null });
    expect(await checkVpnIp("0.0.0.0", null)).toEqual({
      detected: null,
      source: null,
    });
  });

  it("missing file → null (no throw)", async () => {
    const { checkVpnIp } = await loadService({
      datacenter: path.join(fixtureDir, "missing.txt"),
    });
    expect(await checkVpnIp("192.0.2.5", null)).toEqual({
      detected: null,
      source: null,
    });
  });

  it("ASN match without CIDR list → asn source", async () => {
    const { checkVpnIp } = await loadService({ asns: "13335" });
    expect(await checkVpnIp("8.8.8.8", "13335")).toEqual({
      detected: true,
      source: "asn",
    });
  });

  it("CIDR hit takes precedence over ASN for source", async () => {
    const { checkVpnIp } = await loadService({
      datacenter: fixturePath,
      asns: "13335",
    });
    expect(await checkVpnIp("192.0.2.5", "13335")).toEqual({
      detected: true,
      source: "cidr",
    });
  });

  it("range boundary start and end are inclusive", async () => {
    const { checkVpnIp } = await loadService({ datacenter: fixturePath });
    expect(await checkVpnIp("192.0.2.0", null)).toEqual({
      detected: true,
      source: "cidr",
    });
    expect(await checkVpnIp("192.0.2.255", null)).toEqual({
      detected: true,
      source: "cidr",
    });
  });


  describe("localListVpnProvider (contract mapping)", () => {
  it("CIDR hit maps to isVpn true, confidence 1.0, source local-list", async () => {
    const { localListVpnProvider } = await loadService({ datacenter: fixturePath });
    expect(await localListVpnProvider.detect("192.0.2.5", null)).toEqual({
      isVpn: true,
      confidence: 1.0,
      source: "local-list",
    });
  });

  it("ASN hit maps to isVpn true, confidence 0.9, source local-list", async () => {
    const { localListVpnProvider } = await loadService({ asns: "13335" });
    expect(await localListVpnProvider.detect("8.8.8.8", "13335")).toEqual({
      isVpn: true,
      confidence: 0.9,
      source: "local-list",
    });
  });

  it("miss maps to isVpn false, confidence 0, source none", async () => {
    const { localListVpnProvider } = await loadService({ datacenter: fixturePath });
    expect(await localListVpnProvider.detect("192.0.3.1", null)).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });

  it("missing files degrade to none, never throw", async () => {
    const { localListVpnProvider } = await loadService({
      datacenter: path.join(fixtureDir, "missing.txt"),
    });
    expect(await localListVpnProvider.detect("192.0.2.5", null)).toEqual({
      isVpn: false,
      confidence: 0,
      source: "none",
    });
  });
});
});
