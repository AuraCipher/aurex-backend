import type { Pool } from "pg";

/**
 * Phase D composite risk score.
 *
 * Pure scoring + fire-and-forget audit logging. Phase C mechanisms
 * (impossible-travel hard block, step-up OTP, "wasn't me" alert) are NOT
 * replaced — callers only invoke this after evaluateDevice returns step_up or
 * proceed.
 */

export interface RiskScoreInputs {
  deviceKnown: boolean;
  locationNew: boolean;
  vpnDetected: boolean;
  travelDistanceKm: number | null;
  travelSpeedKmh: number | null;
}

export type RiskTier = "low" | "medium" | "high";

export interface RiskScoreResult {
  score: number;
  tier: RiskTier;
  reasons: string[];
}

export function computeRiskScore(inputs: RiskScoreInputs): RiskScoreResult {
  let score = 0;
  const reasons: string[] = [];

  if (!inputs.deviceKnown) {
    score += 20;
    reasons.push("device_unknown");
  }
  if (inputs.locationNew) {
    score += 15;
    reasons.push("location_new");
  }
  if (inputs.vpnDetected) {
    score += 25;
    reasons.push("vpn_detected");
  }

  if (
    inputs.travelDistanceKm !== null &&
    inputs.travelSpeedKmh !== null &&
    inputs.travelDistanceKm > 250 &&
    inputs.travelSpeedKmh > 500
  ) {
    score += 20;
    reasons.push("travel_high");
  } else if (
    inputs.travelDistanceKm !== null &&
    inputs.travelSpeedKmh !== null &&
    inputs.travelDistanceKm > 100 &&
    inputs.travelSpeedKmh > 150
  ) {
    score += 10;
    reasons.push("travel_moderate");
  }

  const tier: RiskTier =
    score >= 55 ? "high" : score >= 25 ? "medium" : "low";

  return { score, tier, reasons };
}

export interface RiskEventRow {
  user_id: number;
  device_fingerprint: string;
  ip: string;
  score: number;
  tier: RiskTier;
  reasons: string[];
  vpn_detected: boolean;
  device_known: boolean;
  location_new: boolean;
  travel_severity: "none" | "moderate" | "high" | null;
}

/**
 * Fire-and-forget INSERT into login_risk_events.
 * Never throws. Caller must void + .catch(console.error).
 */
export async function logRiskEvent(pool: Pool, event: RiskEventRow): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO login_risk_events
         (user_id, device_fingerprint, ip, score, tier, reasons,
          vpn_detected, device_known, location_new, travel_severity)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        event.user_id,
        event.device_fingerprint,
        event.ip,
        event.score,
        event.tier,
        event.reasons,
        event.vpn_detected,
        event.device_known,
        event.location_new,
        event.travel_severity,
      ]
    );
  } catch (error) {
    console.error(
      `[risk] logRiskEvent failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}
