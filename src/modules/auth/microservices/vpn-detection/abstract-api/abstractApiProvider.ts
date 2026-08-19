/**
 * Abstract API (IP Geolocation) secondary fallback provider for the
 * vpn-detection category. Only called when the local list misses AND the
 * ProxyCheck.io primary fallback failed (network error, rate-limited, or
 * daily quota exhausted).
 *
 * Contract (verified against Abstract API's live docs):
 *   GET https://ipgeolocation.abstractapi.com/v1/?api_key={KEY}&ip_address={ip}
 *   200 → { "security": { "is_vpn": bool }, ... }   (is_vpn covers VPN or proxy)
 *   422 → quota reached (free plans); 429 → rate limit; 401 → bad key.
 *
 * Self-degrades to `{ isVpn: false, confidence: 0, source: "none" }` when the
 * key is absent, the breaker is hot, or any request fails — never throws.
 */

import { config } from "../../../../../shared/config/config";

const COOLDOWN_MS = 5 * 60 * 1000;

let callCount = 0;
let quotaExhaustedUntil = 0;

export function getAbstractApiCallCount(): number {
  return callCount;
}

/** Test-only: clears the in-memory circuit breaker state. */
export function resetAbstractApiCircuitBreaker(): void {
  quotaExhaustedUntil = 0;
}

export interface AbstractApiDetector {
  detect(ip: string): Promise<{
    isVpn: boolean;
    confidence: number;
    source: "abstract-api" | "none";
  }>;
}

export const abstractApiVpnProvider: AbstractApiDetector = {
  async detect(ip: string) {
    const key = config.abstract_ip_api_key;
    if (!key) {
      return { isVpn: false, confidence: 0, source: "none" };
    }
    if (Date.now() < quotaExhaustedUntil) {
      return { isVpn: false, confidence: 0, source: "none" };
    }
    try {
      callCount += 1;
      const res = await fetch(
        `https://ipgeolocation.abstractapi.com/v1/?api_key=${encodeURIComponent(
          key
        )}&ip_address=${encodeURIComponent(ip)}`
      );
      // 422 quota reached, 429 rate limit → circuit-break for the cooldown.
      if (res.status === 422 || res.status === 429) {
        quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
        return { isVpn: false, confidence: 0, source: "none" };
      }
      if (!res.ok) {
        // 401 / 500 / 503 etc. — transient or auth failure, no breaker.
        return { isVpn: false, confidence: 0, source: "none" };
      }
      const body = (await res.json()) as { security?: { is_vpn?: unknown } };
      const isVpn = body.security?.is_vpn === true;
      return { isVpn, confidence: isVpn ? 1 : 0, source: "abstract-api" as const };
    } catch {
      return { isVpn: false, confidence: 0, source: "none" };
    }
  },
};
