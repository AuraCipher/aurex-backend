import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockConfig, mockOpen } = vi.hoisted(() => ({
  mockConfig: {
    geoip_mmdb_path: undefined as string | undefined,
    geoip_asn_mmdb_path: undefined as string | undefined,
  },
  mockOpen: vi.fn(),
}));

vi.mock("../../../../../../../src/shared/config/config", () => ({ config: mockConfig }));
vi.mock("maxmind", () => ({
  default: { open: mockOpen },
  open: mockOpen,
  Reader: class {},
}));

// geoService caches the opened reader as a module promise, so each test gets a
// fresh module instance (resetModules) to keep the lazy-cache deterministic.
async function load() {
  vi.resetModules();
  return import("../../../../../../../src/modules/auth/microservices/geoip/maxmind/geoService");
}

const EMPTY = { lat: null, lon: null, city: null, country: null, asn: null };

describe("shared/device/geoService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfig.geoip_mmdb_path = undefined;
    mockConfig.geoip_asn_mmdb_path = undefined;
  });

  it("geoEnabled() is false and lookupGeo degrades when no path is configured", async () => {
    const { geoEnabled, lookupGeo } = await load();
    expect(geoEnabled()).toBe(false);
    await expect(lookupGeo("1.2.3.4")).resolves.toEqual(EMPTY);
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("never calls the reader for 0.0.0.0 / empty ip", async () => {
    mockConfig.geoip_mmdb_path = "/data/GeoLite2-City.mmdb";
    const { lookupGeo } = await load();
    await lookupGeo("0.0.0.0");
    await lookupGeo("");
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("resolves a full GeoLookup (city + ASN) from the fake readers", async () => {
    mockConfig.geoip_mmdb_path = "/data/GeoLite2-City.mmdb";
    mockConfig.geoip_asn_mmdb_path = "/data/GeoLite2-ASN.mmdb";
    const cityReader = {
      get: vi.fn(() => ({
        location: { latitude: 33.69, longitude: 73.05 },
        city: { names: { en: "Islamabad" } },
        country: { iso_code: "PK" },
      })),
    };
    const asnReader = { get: vi.fn(() => ({ autonomous_system_number: 45678 })) };
    mockOpen.mockResolvedValueOnce(cityReader).mockResolvedValueOnce(asnReader);

    const { lookupGeo } = await load();
    await expect(lookupGeo("8.8.8.8")).resolves.toEqual({
      lat: 33.69,
      lon: 73.05,
      city: "Islamabad",
      country: "PK",
      asn: "45678",
    });
    expect(mockOpen).toHaveBeenCalledWith("/data/GeoLite2-City.mmdb", expect.objectContaining({ watchForUpdates: true }));
    expect(mockOpen).toHaveBeenCalledWith("/data/GeoLite2-ASN.mmdb", expect.anything());
  });

  it("degrading: reader open failure yields all-null lookup (never throws)", async () => {
    mockConfig.geoip_mmdb_path = "/data/GeoLite2-City.mmdb";
    mockOpen.mockRejectedValueOnce(new Error("file missing"));

    const { lookupGeo } = await load();
    await expect(lookupGeo("8.8.8.8")).resolves.toEqual(EMPTY);
  });

  it("degrading: unknown ip in the DB yields all-null lookup", async () => {
    mockConfig.geoip_mmdb_path = "/data/GeoLite2-City.mmdb";
    mockOpen.mockResolvedValueOnce({ get: () => null });

    const { lookupGeo } = await load();
    await expect(lookupGeo("8.8.8.8")).resolves.toEqual(EMPTY);
  });
});