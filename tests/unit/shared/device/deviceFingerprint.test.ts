import { describe, it, expect } from "vitest";
import { computeDeviceFingerprint, NO_SIGNAL_FINGERPRINT } from "../../../../src/shared/device/deviceFingerprint";

const BASE = {
  "user-agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit",
  "accept-language": "en-US,en;q=0.9",
  accept: "text/html,application/xhtml+xml",
  "sec-ch-ua": '"Chromium";v="124"',
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"Android"',
};

describe("shared/device/deviceFingerprint", () => {
  it("is deterministic for identical headers", () => {
    expect(computeDeviceFingerprint(BASE)).toBe(computeDeviceFingerprint(BASE));
  });

  it("is stable across case and whitespace differences", () => {
    const noisy = {
      ...BASE,
      "user-agent": "  mozilla/5.0   (linux; android 13) applewebkit ",
    };
    expect(computeDeviceFingerprint(noisy)).toBe(computeDeviceFingerprint(BASE));
  });

  it("drops accept-language q-values and sorts segments (q reordering is stable)", () => {
    const variant = {
      ...BASE,
      "accept-language": "en;q=0.9,en-US;q=0.8",
    };
    expect(computeDeviceFingerprint(variant)).toBe(computeDeviceFingerprint(BASE));
  });

  it("changes when a real header differs", () => {
    const different = { ...BASE, "sec-ch-ua-mobile": "?1" };
    expect(computeDeviceFingerprint(different)).not.toBe(computeDeviceFingerprint(BASE));
  });

  it("does NOT incorporate IP/x-forwarded-for (IP is stored separately)", () => {
    const withIp1 = { ...BASE, "x-forwarded-for": "1.1.1.1" };
    const withIp2 = { ...BASE, "x-forwarded-for": "9.9.9.9" };
    const noIp = { ...BASE };
    expect(computeDeviceFingerprint(withIp1)).toBe(computeDeviceFingerprint(withIp2));
    expect(computeDeviceFingerprint(withIp1)).toBe(computeDeviceFingerprint(noIp));
  });

  it("handles missing headers without throwing", () => {
    expect(computeDeviceFingerprint({})).toBe(NO_SIGNAL_FINGERPRINT);
    expect(computeDeviceFingerprint({ "user-agent": "x" })).not.toBe(NO_SIGNAL_FINGERPRINT);
  });
});