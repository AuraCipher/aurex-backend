import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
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

  it("computes a digest of the trimmed x-device-id when present (Part C)", () => {
    // The stable opaque device identity REPLACES the weak header hash.
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "abc" })).toBe(
      createHash("sha256").update("abc").digest("hex")
    );
    // Trimmed — surrounding whitespace is not part of the identity.
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "  abc  " })).toBe(
      createHash("sha256").update("abc").digest("hex")
    );
    // Case is significant (opaque id — not lowercased).
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "ABC" })).not.toBe(
      computeDeviceFingerprint({ ...BASE, "x-device-id": "abc" })
    );
    // Never equal to the header-only fingerprint for the same request.
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "abc" })).not.toBe(
      computeDeviceFingerprint(BASE)
    );
  });

  it("is byte-identical to the pre-existing header hash when x-device-id is absent (Part C)", () => {
    // Regression guard: the absent-path must produce the EXACT prior bytes, not
    // merely "a stable value". Captured digest of the six BASE headers before the
    // Part C change — if this fails, the header loop was touched.
    const PRE_CHANGE_BASE_DIGEST =
      "7f4c994c61f191f9e6106d9f7e2f07d2294597d78c151ce7d4f7952e4f161d71";
    expect(computeDeviceFingerprint(BASE)).toBe(PRE_CHANGE_BASE_DIGEST);
    // An empty / whitespace-only device id is treated as absent too.
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "" })).toBe(
      PRE_CHANGE_BASE_DIGEST
    );
    expect(computeDeviceFingerprint({ ...BASE, "x-device-id": "   " })).toBe(
      PRE_CHANGE_BASE_DIGEST
    );
  });
});