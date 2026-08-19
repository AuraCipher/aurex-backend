/**
 * Abstract Phone Validation — primary API fallback for phone-intelligence.
 *
 * Contract (verified against Abstract's live docs):
 *   GET https://phonevalidation.abstractapi.com/v1/?api_key={KEY}&phone={n}
 *   200 → { phone, valid, format, country, location, type, carrier }
 *   type ∈ Landline | Mobile | Satellite | Premium | Paging | Special |
 *         Toll_Free | Unknown   (NO voip / NO disposable field — positives
 *         cannot come from this provider; it contributes lineType only)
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
    lineType: "mobile" | "landline" | "unknown";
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
          `https://phonevalidation.abstractapi.com/v1/?api_key=${encodeURIComponent(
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
        const body = (await res.json()) as { valid?: unknown; type?: unknown };
        const type = typeof body.type === "string" ? body.type.toLowerCase() : "";
        let lineType: "mobile" | "landline" | "unknown" = "unknown";
        if (type === "mobile") lineType = "mobile";
        else if (type === "landline") lineType = "landline";
        const valid = body.valid === true;
        return {
          isDisposable: false,
          lineType,
          confidence: valid && lineType !== "unknown" ? 0.5 : 0,
          source: "abstract" as const,
        };
      } catch {
        return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
      }
    }) as Promise<{
      isDisposable: boolean;
      lineType: "mobile" | "landline" | "unknown";
      confidence: number;
      source: "abstract" | "none";
    }>;
  },
};