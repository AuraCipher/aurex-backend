import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/phone-intelligence (hybrid detector)", () => {
  let getCached: ReturnType<typeof vi.fn>;
  let cacheWrite: ReturnType<typeof vi.fn>;
  let abstractCheck: ReturnType<typeof vi.fn>;
  let omkarcloudCheck: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    getCached = vi.fn();
    cacheWrite = vi.fn();
    abstractCheck = vi.fn();
    omkarcloudCheck = vi.fn();
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/phone-intelligence/local-cache/phoneCacheProvider",
      () => ({
        getCachedPhoneIntel: getCached,
        cachePhoneIntel: cacheWrite,
      })
    );
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/phone-intelligence/abstract/abstractPhoneProvider",
      () => ({ abstractPhoneProvider: { check: abstractCheck } })
    );
    vi.doMock(
      "../../../../../../src/modules/auth/microservices/phone-intelligence/omkarcloud/omkarcloudProvider",
      () => ({ omkarcloudPhoneProvider: { check: omkarcloudCheck } })
    );
  });

  async function loadHybrid() {
    const mod = await import(
      "../../../../../../src/modules/auth/microservices/phone-intelligence"
    );
    return mod.phoneIntelligence;
  }

  it("cache hit → returned immediately, ZERO API calls, nothing re-cached", async () => {
    getCached.mockResolvedValue({
      prefix: "141555",
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "local-cache",
      confirmedAt: new Date(),
    });
    const phoneIntelligence = await loadHybrid();
    expect(await phoneIntelligence.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "local-cache",
    });
    expect(abstractCheck).not.toHaveBeenCalled();
    expect(omkarcloudCheck).not.toHaveBeenCalled();
    expect(cacheWrite).not.toHaveBeenCalled();
  });

  it("cache miss + Abstract succeeds → abstract result, cached, omkarcloud NEVER called", async () => {
    getCached.mockResolvedValue(null);
    abstractCheck.mockResolvedValue({
      isDisposable: false,
      lineType: "mobile",
      confidence: 0.5,
      source: "abstract",
    });
    const phoneIntelligence = await loadHybrid();
    expect(await phoneIntelligence.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "mobile",
      confidence: 0.5,
      source: "abstract",
    });
    expect(omkarcloudCheck).not.toHaveBeenCalled();
    expect(cacheWrite).toHaveBeenCalledWith("+14155551234", expect.objectContaining({ source: "abstract" }));
  });

  it("cache miss + Abstract unavailable + omkarcloud succeeds → omkarcloud result, cached", async () => {
    getCached.mockResolvedValue(null);
    abstractCheck.mockResolvedValue({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    omkarcloudCheck.mockResolvedValue({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "omkarcloud",
    });
    const phoneIntelligence = await loadHybrid();
    expect(await phoneIntelligence.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "omkarcloud",
    });
    expect(cacheWrite).toHaveBeenCalledWith("+14155551234", expect.objectContaining({ source: "omkarcloud" }));
  });

  it("all three fail → clean degrade, never throws", async () => {
    getCached.mockResolvedValue(null);
    abstractCheck.mockResolvedValue({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    omkarcloudCheck.mockResolvedValue({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    const phoneIntelligence = await loadHybrid();
    expect(await phoneIntelligence.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(cacheWrite).not.toHaveBeenCalled();
  });
});