/**
 * IPQualityScore fallback provider (vpn-detection category).
 *
 * Called ONLY when the local CIDR list misses (hybrid logic lives in the
 * category root). Real API contract (fetched from IPQS docs):
 *
 *   GET https://ipqualityscore.com/api/json/ip/{API_KEY}/{ip}?strictness=1
 *
 * Success: { success:true, proxy, vpn, tor, active_vpn, active_tor,
 *            is_crawler, bot_status, security_scanner,
 *            fraud_score: 0-100, connection_type, message, request_id, ... }
 * Error:   { success:false, message, request_id }  (insufficient credits,
 *            invalid IP, ...) — no documented HTTP status, so verdicts are
 *            driven by the `success` flag alone.
 *
 * Degrade contract: no IPQS_API_KEY configured → return a clean "not
 * configured" result (isVpn false, source "none") WITHOUT any network call
 * and WITHOUT throwing, so the category falls back to local-list-only
 * behavior. This provider never throws, period.
 */

import { config } from "../../../../../shared/config/config";
import type { VpnDetector, VpnDetectionResult } from "../contract";

const IPQS_ENDPOINT = "https://ipqualityscore.com/api/json/ip";
const REQUEST_TIMEOUT_MS = 5000;

/** Simple counter so the project owner can watch free-tier usage. */
let ipqsCalls = 0;

/** Number of real IPQS API requests made this process lifetime. */
export function getIpqsCallCount(): number {
  return ipqsCalls;
}

function notConfigured(): VpnDetectionResult {
  return { isVpn: false, confidence: 0, source: "none" };
}

function clampScore(score: unknown): number {
  const n = typeof score === "number" ? score : Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
}

export const ipqsVpnProvider: VpnDetector = {
  async detect(ip: string): Promise<VpnDetectionResult> {
    const apiKey = (config.ipqs_api_key || "").trim();
    if (!apiKey) {
      return notConfigured();
    }

    let response: Response;
    try {
      ipqsCalls += 1;
      console.info(`[vpn/ipqs] lookup ${ip}`);
      response = await fetch(
        `${IPQS_ENDPOINT}/${apiKey}/${encodeURIComponent(ip)}?strictness=1`,
        { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
      );
    } catch (err) {
      console.error(
        `[vpn/ipqs] request failed for ${ip}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return notConfigured();
    }

    try {
      const body: Record<string, unknown> = await response.json();
      if (body.success !== true) {
        console.warn(
          `[vpn/ipqs] API error for ${ip}: ${String(body.message ?? "unknown")}`
        );
        return notConfigured();
      }
      // Proxy/VPN/Tor flags: any hit is a positive verdict. `proxy` covers
      // residential proxies — precisely what the static CIDR list can't see.
      const isVpn = Boolean(
        body.vpn ||
          body.proxy ||
          body.tor ||
          body.active_vpn ||
          body.active_tor
      );
      return {
        isVpn,
        confidence: clampScore(body.fraud_score),
        source: "ipqs",
      };
    } catch (err) {
      console.error(
        `[vpn/ipqs] unparseable response for ${ip}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
      return notConfigured();
    }
  },
};