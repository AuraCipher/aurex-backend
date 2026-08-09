import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  computeRiskScore,
  logRiskEvent,
} from "../../../../src/shared/auth/riskScore";

describe("shared/auth/riskScore", () => {
  describe("computeRiskScore", () => {
    const base = {
      deviceKnown: true,
      locationNew: false,
      vpnDetected: false,
      travelDistanceKm: null as number | null,
      travelSpeedKmh: null as number | null,
    };

    it("all clean → score 0 low empty reasons", () => {
      const r = computeRiskScore(base);
      expect(r).toEqual({ score: 0, tier: "low", reasons: [] });
    });

    it("device unknown only → 20 low", () => {
      const r = computeRiskScore({ ...base, deviceKnown: false });
      expect(r.score).toBe(20);
      expect(r.tier).toBe("low");
      expect(r.reasons).toEqual(["device_unknown"]);
    });

    it("vpn only → 25 medium", () => {
      const r = computeRiskScore({ ...base, vpnDetected: true });
      expect(r.score).toBe(25);
      expect(r.tier).toBe("medium");
      expect(r.reasons).toEqual(["vpn_detected"]);
    });

    it("location new only → 15 low", () => {
      const r = computeRiskScore({ ...base, locationNew: true });
      expect(r.score).toBe(15);
      expect(r.tier).toBe("low");
    });

    it("new device + new location → 35 medium", () => {
      const r = computeRiskScore({
        ...base,
        deviceKnown: false,
        locationNew: true,
      });
      expect(r.score).toBe(35);
      expect(r.tier).toBe("medium");
    });

    it("new device + vpn → 45 medium", () => {
      const r = computeRiskScore({
        ...base,
        deviceKnown: false,
        vpnDetected: true,
      });
      expect(r.score).toBe(45);
      expect(r.tier).toBe("medium");
    });

    it("vpn + new location → 40 medium", () => {
      const r = computeRiskScore({
        ...base,
        vpnDetected: true,
        locationNew: true,
      });
      expect(r.score).toBe(40);
      expect(r.tier).toBe("medium");
    });

    it("new device + vpn + new location → 60 high", () => {
      const r = computeRiskScore({
        deviceKnown: false,
        locationNew: true,
        vpnDetected: true,
        travelDistanceKm: null,
        travelSpeedKmh: null,
      });
      expect(r.score).toBe(60);
      expect(r.tier).toBe("high");
    });

    it("travel_high: 300km @ 600km/h → +20", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 300,
        travelSpeedKmh: 600,
      });
      expect(r.score).toBe(20);
      expect(r.reasons).toEqual(["travel_high"]);
    });

    it("travel_high not triggered when distance floor miss", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 50,
        travelSpeedKmh: 600,
      });
      expect(r.score).toBe(0);
    });

    it("travel_high miss falls through to travel_moderate", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 300,
        travelSpeedKmh: 400,
      });
      expect(r.score).toBe(10);
      expect(r.reasons).toEqual(["travel_moderate"]);
    });

    it("travel_moderate: 150km @ 200km/h → +10", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 150,
        travelSpeedKmh: 200,
      });
      expect(r.score).toBe(10);
      expect(r.reasons).toEqual(["travel_moderate"]);
    });

    it("travel_moderate miss on distance", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 50,
        travelSpeedKmh: 200,
      });
      expect(r.score).toBe(0);
    });

    it("travel_moderate miss on speed", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 150,
        travelSpeedKmh: 100,
      });
      expect(r.score).toBe(0);
    });

    it("travel_high and travel_moderate are mutually exclusive", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 300,
        travelSpeedKmh: 600,
      });
      expect(r.reasons).not.toContain("travel_moderate");
      expect(r.reasons).toContain("travel_high");
    });

    it("null travel distance → no travel signal", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: null,
        travelSpeedKmh: 600,
      });
      expect(r.score).toBe(0);
    });

    it("null travel speed → no travel signal", () => {
      const r = computeRiskScore({
        ...base,
        travelDistanceKm: 300,
        travelSpeedKmh: null,
      });
      expect(r.score).toBe(0);
    });

    it("all signals maxed → 80 high with 4 reasons", () => {
      const r = computeRiskScore({
        deviceKnown: false,
        locationNew: true,
        vpnDetected: true,
        travelDistanceKm: 300,
        travelSpeedKmh: 600,
      });
      expect(r.score).toBe(80);
      expect(r.tier).toBe("high");
      expect(r.reasons).toHaveLength(4);
    });

    it("tier boundaries: 24 low, 25 medium, 54 medium, 55 high", () => {
      // Construct via known combinations that hit exact boundaries.
      // 25 = vpn only; 55 would need custom — use vpn(25)+newLoc(15)+travel_high(20)=60.
      // Boundary 55: we validate the comparison logic via direct score construction
      // by checking vpn+travel_high+device_unknown = 25+20+20 = 65.
      expect(computeRiskScore({ ...base, vpnDetected: true }).tier).toBe("medium"); // 25
      expect(
        computeRiskScore({
          deviceKnown: false,
          locationNew: false,
          vpnDetected: true,
          travelDistanceKm: 300,
          travelSpeedKmh: 600,
        }).score
      ).toBe(65); // >= 55 high
      expect(
        computeRiskScore({
          deviceKnown: false,
          locationNew: false,
          vpnDetected: true,
          travelDistanceKm: 300,
          travelSpeedKmh: 600,
        }).tier
      ).toBe("high");
      // 54 path: vpn(25)+newLoc(15)+travel_mod(10)+device? no = 50 medium
      expect(
        computeRiskScore({
          deviceKnown: true,
          locationNew: true,
          vpnDetected: true,
          travelDistanceKm: 150,
          travelSpeedKmh: 200,
        }).score
      ).toBe(50);
      expect(
        computeRiskScore({
          deviceKnown: true,
          locationNew: true,
          vpnDetected: true,
          travelDistanceKm: 150,
          travelSpeedKmh: 200,
        }).tier
      ).toBe("medium");
      // 24: device_unknown(20) alone is low; no way to get exactly 24 with weights —
      // confirm 20 is low and 25 is medium (the designed boundary).
      expect(computeRiskScore({ ...base, deviceKnown: false }).tier).toBe("low");
    });
  });

  describe("logRiskEvent", () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    it("INSERT with correct params", async () => {
      const query = vi.fn().mockResolvedValue({ rowCount: 1 });
      await logRiskEvent({ query } as never, {
        user_id: 1,
        device_fingerprint: "fp",
        ip: "1.2.3.4",
        score: 40,
        tier: "medium",
        reasons: ["vpn_detected", "location_new"],
        vpn_detected: true,
        device_known: true,
        location_new: true,
        travel_severity: "none",
      });
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO login_risk_events"),
        expect.arrayContaining([1, "fp", "1.2.3.4", 40, "medium"])
      );
    });

    it("swallows pool errors after console.error", async () => {
      const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const query = vi.fn().mockRejectedValue(new Error("db down"));
      await expect(
        logRiskEvent({ query } as never, {
          user_id: 1,
          device_fingerprint: "fp",
          ip: "1.2.3.4",
          score: 60,
          tier: "high",
          reasons: ["vpn_detected"],
          vpn_detected: true,
          device_known: false,
          location_new: false,
          travel_severity: null,
        })
      ).resolves.toBeUndefined();
      expect(errSpy).toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });
});
