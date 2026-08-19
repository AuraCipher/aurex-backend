/**
 * ProxyCheck.io v3 fallback provider for the vpn-detection category.
 *
 * Contract (verified against proxycheck.io's live v3 docs, stable
 * 24-June-2026 release):
 *   GET https://proxycheck.io/v3/{ip}?key={KEY}
 *   {"status":"ok","<ip>":{"network":{...},"detections":{"anonymous":bool,
 *    "proxy":bool,"vpn":bool,"tor":bool,"hosting":bool,"confidence":0-100,...}}}
 *
 * Status semantics: ok=200, warning=200 (may carry quota-allowance messages),
 * denied=429/401/403 (incl. daily quota exhausted), error=400.
 *
 * Self-degrades to `{ isVpn: false, confidence: 0, source: "none" }` when the
 * key is absent, the circuit breaker is hot, or any request fails — never
 * throws. Breaker: a denied/quota-exhausted response opens a short in-memory
 * cooldown so the daily-exhausted provider is not hammered on every login.
 */

import { config } from "../../../../../shared/config/config";

const COOLDOWN_MS = 5 * 60 * 1000;

let callCount = 0;
let quotaExhaustedUntil = 0;

export function getProxyCheckCallCount(): number {
  return callCount;
}

/** Test-only: clears the in-memory circuit breaker state. */
export function resetProxyCheckCircuitBreaker(): void {
  quotaExhaustedUntil = 0;
}

function isQuotaExhaustedMessage(message: string): boolean {
  return /exhausted|allowance|queries? (left|limit)/i.test(message);
}

export interface ProxyCheckDetector {
  detect(ip: string): Promise<{
    isVpn: boolean;
    confidence: number;
    source: "proxycheck" | "none";
  }>;
}

export const proxyCheckVpnProvider: ProxyCheckDetector = {
  async detect(ip: string) {
    const key = config.proxycheck_api_key;
    if (!key) {
      return { isVpn: false, confidence: 0, source: "none" };
    }
    if (Date.now() < quotaExhaustedUntil) {
      return { isVpn: false, confidence: 0, source: "none" };
    }
    try {
      callCount += 1;
      const res = await fetch(`https://proxycheck.io/v3/${encodeURIComponent(ip)}?key=${encodeURIComponent(key)}`);
      if (!res.ok) {
        // 429/401/403 → denied (quota exhausted, rate-limited, or blocked).
        quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
        return { isVpn: false, confidence: 0, source: "none" };
      }
      const body = (await res.json()) as {
        status?: string;
        message?: string;
        [key: string]: unknown;
      };
      const status = typeof body.status === "string" ? body.status : "";
      const message = typeof body.message === "string" ? body.message : "";
      if (status === "denied") {
        quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
        return { isVpn: false, confidence: 0, source: "none" };
      }
      if (status === "error") {
        return { isVpn: false, confidence: 0, source: "none" };
      }
      // warning (HTTP 200) may still indicate a consumed burst token / gone
      // over the daily allowance → treat as exhausted so Abstract is tried.
      if (status === "warning" && isQuotaExhaustedMessage(message)) {
        quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
        return { isVpn: false, confidence: 0, source: "none" };
      }
      const entry = body[ip] as
        | { detections?: Record<string, unknown> }
        | undefined;
      const detections = entry?.detections ?? {};
      const toBool = (v: unknown): boolean => v === true;
      const isVpn =
        toBool(detections["anonymous"]) ||
        toBool(detections["proxy"]) ||
        toBool(detections["vpn"]) ||
        toBool(detections["tor"]) ||
        toBool(detections["hosting"]);
      const rawConfidence = detections["confidence"];
      const confidence =
        typeof rawConfidence === "number" && Number.isFinite(rawConfidence)
          ? Math.min(Math.max(rawConfidence, 0), 100) / 100
          : 0;
      return { isVpn, confidence, source: "proxycheck" as const };
    } catch {
      return { isVpn: false, confidence: 0, source: "none" };
    }
  },
};
