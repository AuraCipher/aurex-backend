/**
 * Abstract Phone Intelligence — primary API fallback for phone-intelligence.
 *
 * Contract (verified against Abstract's live docs + live probe):
 *   GET https://phoneintelligence.abstractapi.com/v1/?api_key={KEY}&phone={n}
 *   200 → {
 *     phone_carrier.line_type   mobile|landline|voip|toll_free|personal|pager|unknown
 *     phone_validation.is_valid bool, .is_voip bool, .line_status active|inactive
 *     phone_risk.is_disposable  bool, .risk_level low|medium|high,
 *                              .is_abuse_detected bool
 *     phone_location / phone_messaging / phone_breaches ...
 *   }
 *   NOTE: unlike the legacy Phone Validation API, the Intelligence API DOES
 *   expose is_voip + is_disposable — Abstract can now contribute positive
 *   disposable verdicts (confidence 1.0).
 *   Errors: 401 bad key; 422 quota reached; 429 rate limit; 500/503.
 *
 * Rate limiting: docs state free plans are limited to 1 request/second.
 * A promise-chain queue enforces a minimum 1000ms spacing between calls
 * (never exceeds the documented cap, even under a burst).
 * 422/429 open a 5-minute in-memory circuit breaker → hybrid falls to
 * omkarcloud. Never throws; no key → instant "none".
 */

import { config } from "../../../../../shared/config/config";

const MIN_SPACING_MS = 1000;
const COOLDOWN_MS = 5 * 60 * 1000;

let callCount = 0;
let quotaExhaustedUntil = 0;
let lastCallAt = 0;
let queueTail: Promise<unknown> = Promise.resolve();

export function getAbstractPhoneCallCount(): number {
  return callCount;
}

/** Test-only: clears circuit breaker + spacing state. */
export function resetAbstractPhoneState(): void {
  quotaExhaustedUntil = 0;
  lastCallAt = 0;
  queueTail = Promise.resolve();
}

/** Serializes calls so at most one API request fires per MIN_SPACING_MS. */
function scheduleCall(fn: () => Promise<unknown>): Promise<unknown> {
  const run = queueTail.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, lastCallAt + MIN_SPACING_MS - now);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastCallAt = Date.now();
    return fn();
  });
  queueTail = run.catch(() => undefined);
  return run;
}

export interface AbstractPhoneDetector {
  check(phoneNumber: string): Promise<{
    isDisposable: boolean;
    lineType: "mobile" | "landline" | "voip" | "unknown";
    confidence: number;
    source: "abstract" | "none";
  }>;
}

export const abstractPhoneProvider: AbstractPhoneDetector = {
  async check(phoneNumber: string) {
    const key = config.abstract_phone_api_key;
    if (!key) {
      return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
    }
    if (Date.now() < quotaExhaustedUntil) {
      return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
    }
    return scheduleCall(async () => {
      try {
        const digits = phoneNumber.replace(/\D/g, "");
        callCount += 1;
        const res = await fetch(
          `https://phoneintelligence.abstractapi.com/v1/?api_key=${encodeURIComponent(
            key
          )}&phone=${encodeURIComponent(digits)}`
        );
        if (res.status === 422 || res.status === 429) {
          quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
          return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
        }
        if (!res.ok) {
          return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
        }
        const body = (await res.json()) as {
          phone_carrier?: { line_type?: unknown };
          phone_validation?: { is_valid?: unknown; is_voip?: unknown };
          phone_risk?: { is_disposable?: unknown };
        };
        const rawType =
          typeof body.phone_carrier?.line_type === "string"
            ? body.phone_carrier.line_type.toLowerCase()
            : "";
        let lineType: "mobile" | "landline" | "voip" | "unknown" = "unknown";
        if (rawType === "mobile") lineType = "mobile";
        else if (rawType === "landline") lineType = "landline";
        else if (rawType === "voip") lineType = "voip";
        const isValid = body.phone_validation?.is_valid === true;
        const isVoip = body.phone_validation?.is_voip === true;
        const isDisposable =
          body.phone_risk?.is_disposable === true || isVoip || lineType === "voip";
        return {
          isDisposable,
          lineType,
          confidence: isDisposable ? 1 : isValid && lineType !== "unknown" ? 0.5 : 0,
          source: "abstract" as const,
        };
      } catch {
        return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
      }
    }) as Promise<{
      isDisposable: boolean;
      lineType: "mobile" | "landline" | "voip" | "unknown";
      confidence: number;
      source: "abstract" | "none";
    }>;
  },
};