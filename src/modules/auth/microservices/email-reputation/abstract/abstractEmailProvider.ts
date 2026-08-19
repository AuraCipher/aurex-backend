/**
 * Abstract Email Reputation API — fallback tier for inconclusive local
 * results (per Abstract's per-product rate ceiling, NOT shared account-wide:
 * each Abstract product owns its own API key + limit).
 *
 * Contract (verified against Abstract's live docs):
 *   GET https://emailreputation.abstractapi.com/v1/?api_key={KEY}&email={e}
 *   200 → { email_address, suggested_correction, email_deliverability:
 *             { status: deliverable|undeliverable|unknown, status_detail,
 *               is_format_valid, is_smtp_valid, is_mx_valid, mx_records[] },
 *           email_quality: { score: 0.01-0.99, is_disposable, is_catchall,
 *                            is_role, is_free_email, ... },
 *           email_domain: { domain_age, is_risky_tld, ... },
 *           email_risk: { address_risk_status, domain_risk_status } }
 *   Errors: 400 bad params; 401 bad key; 422 quota reached; 429 rate limit;
 *   500/503 upstream.
 *
 * Rate limiting: free plans are limited to 1 request/second per product.
 * A promise-chain queue enforces >=1000ms spacing (never exceeds the cap even
 * under a burst). 422/429 open a 5-minute in-memory circuit breaker → hybrid
 * falls to the domain-list-only tier. Never throws; no key → instant "none".
 */

import { config } from "../../../../../shared/config/config";

const MIN_SPACING_MS = 1000;
const COOLDOWN_MS = 5 * 60 * 1000;

let callCount = 0;
let quotaExhaustedUntil = 0;
let lastCallAt = 0;
let queueTail: Promise<unknown> = Promise.resolve();

export function getAbstractEmailCallCount(): number {
  return callCount;
}

/** Test-only: clears circuit breaker + spacing state. */
export function resetAbstractEmailState(): void {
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

export type AbstractEmailResult =
  | {
      isDisposable: boolean;
      isValid: boolean;
      deliverabilityScore: number | null;
      source: "abstract";
    }
  | {
      isDisposable: boolean;
      isValid: boolean;
      deliverabilityScore: number | null;
      source: "none";
    };

export interface AbstractEmailDetector {
  check(email: string): Promise<AbstractEmailResult>;
}

export const abstractEmailProvider: AbstractEmailDetector = {
  async check(email: string) {
    const key = config.abstract_email_api_key;
    if (!key) {
      return {
        isDisposable: false,
        isValid: true,
        deliverabilityScore: null,
        source: "none" as const,
      };
    }
    if (Date.now() < quotaExhaustedUntil) {
      return {
        isDisposable: false,
        isValid: true,
        deliverabilityScore: null,
        source: "none" as const,
      };
    }
    return scheduleCall(async () => {
      try {
        callCount += 1;
        const res = await fetch(
          `https://emailreputation.abstractapi.com/v1/?api_key=${encodeURIComponent(
            key
          )}&email=${encodeURIComponent(email)}`
        );
        if (res.status === 422 || res.status === 429) {
          quotaExhaustedUntil = Date.now() + COOLDOWN_MS;
          return {
            isDisposable: false,
            isValid: true,
            deliverabilityScore: null,
            source: "none" as const,
          };
        }
        if (!res.ok) {
          return {
            isDisposable: false,
            isValid: true,
            deliverabilityScore: null,
            source: "none" as const,
          };
        }
        const body = (await res.json()) as {
          email_deliverability?: { status?: unknown };
          email_quality?: { score?: unknown; is_disposable?: unknown };
        };
        const status =
          typeof body.email_deliverability?.status === "string"
            ? body.email_deliverability.status.toLowerCase()
            : "unknown";
        const score = body.email_quality?.score;
        return {
          isDisposable: body.email_quality?.is_disposable === true,
          isValid: status !== "undeliverable",
          deliverabilityScore:
            typeof score === "number" && Number.isFinite(score) ? score : null,
          source: "abstract" as const,
        };
      } catch {
        return {
          isDisposable: false,
          isValid: true,
          deliverabilityScore: null,
          source: "none" as const,
        };
      }
    }) as Promise<AbstractEmailResult>;
  },
};