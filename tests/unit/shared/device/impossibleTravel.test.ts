import { describe, it, expect, vi } from "vitest";
import { haversineKm, isImpossibleTravel } from "../../../../src/shared/device/impossibleTravel";

// Defaults per env: 1100 km/h speed, 250 km distance.
const NOW = Date.parse("2026-08-06T00:00:00Z");

describe("shared/device/impossibleTravel", () => {
  it("haversine sanity: ATL↔LHR is ≈ 7,000 km", () => {
    const km = haversineKm(33.6407, -84.4277, 51.4700, -0.4543);
    expect(km).toBeGreaterThan(6000);
    expect(km).toBeLessThan(8000);
  });

  it("haversine: identical points → 0", () => {
    expect(haversineKm(33.69, 73.05, 33.69, 73.05)).toBe(0);
  });

  it("does NOT trigger for a short distance (below the 250 km floor)", () => {
    const sameCity = isImpossibleTravel({
      lastLat: 33.69,
      lastLon: 73.05,
      lastSeenAt: new Date(NOW - 5 * 60 * 1000), // 5 min ago
      curLat: 33.7,
      curLon: 73.1,
      now: NOW,
    });
    expect(sameCity).toBe(false);
  });

  it("does NOT trigger for slow drift (far but over a long time-gap)", () => {
    // ~7000 km over 12 hours ≈ 580 km/h < 1100 → fine (LVT case)
    const slow = isImpossibleTravel({
      lastLat: 33.6407,
      lastLon: -84.4277,
      lastSeenAt: new Date(NOW - 12 * 60 * 60 * 1000),
      curLat: 51.47,
      curLon: -0.4543,
      now: NOW,
    });
    expect(slow).toBe(false);
  });

  it("triggers when BOTH distance and speed thresholds are exceeded", () => {
    // ~7000 km in 30 min → ~14,000 km/h → impossible travel
    const impossible = isImpossibleTravel({
      lastLat: 33.6407,
      lastLon: -84.4277,
      lastSeenAt: new Date(NOW - 30 * 60 * 1000),
      curLat: 51.47,
      curLon: -0.4543,
      now: NOW,
    });
    expect(impossible).toBe(true);
  });

  it("never divides by zero on a near-zero elapsed time", () => {
    const tight = isImpossibleTravel({
      lastLat: 33.6407,
      lastLon: -84.4277,
      lastSeenAt: new Date(NOW),
      curLat: 51.47,
      curLon: -0.4543,
      now: NOW + 10, // 10 ms later
    });
    expect(tight).toBe(true);
  });
});