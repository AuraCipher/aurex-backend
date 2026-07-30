import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockExistsSync = vi.fn();
const mockReadFileSync = vi.fn();

vi.mock("fs", () => {
  const mocked = {
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
    default: {
      existsSync: mockExistsSync,
      readFileSync: mockReadFileSync,
    },
  };
  return mocked;
});

describe("modules/service-auth/v1/certManagerService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("loadCerts returns null when cert files are missing", async () => {
    mockReadFileSync.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const { loadCerts } = await import("../../../../../src/modules/service-auth/v1/certManagerService");
    expect(loadCerts()).toBeNull();
  });

  it("loadCerts returns Certs object when files exist", async () => {
    mockReadFileSync.mockReturnValue(Buffer.from("cert-data"));
    const { loadCerts } = await import("../../../../../src/modules/service-auth/v1/certManagerService");
    const result = loadCerts();
    expect(result).toHaveProperty("caCert");
    expect(result).toHaveProperty("nodeCert");
    expect(result).toHaveProperty("nodeKey");
    expect(result).toHaveProperty("pythonCert");
    // All should be Buffer instances
    expect(Buffer.isBuffer(result!.caCert)).toBe(true);
    expect(Buffer.isBuffer(result!.nodeCert)).toBe(true);
    expect(Buffer.isBuffer(result!.nodeKey)).toBe(true);
    expect(Buffer.isBuffer(result!.pythonCert)).toBe(true);
  });

  it("loadCerts caches result after first call (singleton pattern)", async () => {
    mockReadFileSync.mockReturnValue(Buffer.from("cert-data"));
    const { loadCerts } = await import("../../../../../src/modules/service-auth/v1/certManagerService");
    const first = loadCerts();
    const second = loadCerts();
    // Must be the exact same object reference (cached)
    expect(first).toBe(second);
    // readFileSync should only be called once (the first invocation loads all 4 files)
    expect(mockReadFileSync).toHaveBeenCalledTimes(4);
  });

  it("startCertRotation starts interval and clears cache on tick", async () => {
    vi.useFakeTimers();
    mockReadFileSync.mockReturnValue(Buffer.from("cert-data"));

    const { loadCerts, startCertRotation } = await import("../../../../../src/modules/service-auth/v1/certManagerService");

    // First call populates cache
    const before = loadCerts();
    expect(before).not.toBeNull();
    mockReadFileSync.mockClear();

    // Start rotation and advance timer to force cache clear + reload
    startCertRotation(1000);
    vi.advanceTimersByTime(1000);

    // After rotation tick, cache was cleared and loadCerts was called again
    // readFileSync was called again (4 files)
    expect(mockReadFileSync).toHaveBeenCalled();

    // The new call returns a fresh Certs object
    const after = loadCerts();
    // Not the exact same reference as before - cache was cleared and reloaded
    // Actually, since it re-reads from disk and creates new Buffer objects, it should be different
    // But our mock returns the same value, so the reference check is:
    // loadedCerts was set to null, then loadCerts() re-created the object
    expect(after).not.toBeNull();

    vi.useRealTimers();
  });

  it("startCertRotation calls setInterval", async () => {
    const spy = vi.spyOn(global, "setInterval").mockReturnValue(123 as any);
    const { startCertRotation } = await import("../../../../../src/modules/service-auth/v1/certManagerService");
    startCertRotation(1000);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("stopCertRotation clears interval", async () => {
    const ciSpy = vi.spyOn(global, "clearInterval").mockImplementation(() => {});
    vi.spyOn(global, "setInterval").mockReturnValue(456 as any);
    const { startCertRotation, stopCertRotation } = await import("../../../../../src/modules/service-auth/v1/certManagerService");
    startCertRotation(1000);
    stopCertRotation();
    expect(ciSpy).toHaveBeenCalled();
    ciSpy.mockRestore();
  });
});
