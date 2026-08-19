/**
 * Self-learning local cache for the phone-intelligence category.
 *
 * No free downloadable list of disposable number ranges exists (carrier-block
 * data is paywalled), so confirmed API verdicts are cached at NPA-NXX
 * granularity (first 6 digits of the E.164 digit string): temp-number
 * services reuse the same blocks, so most real traffic hits the same
 * prefixes. A cache hit costs zero network calls; entries expire after a TTL
 * (90 days) and re-verify via the API chain on next lookup.
 *
 * Persistence: the existing Postgres pool — no new storage mechanism.
 */

import { pool } from "../../../../../shared/db/pool";
import type { PhoneIntelligenceResult, PhoneLineType } from "../contract";

/** 90 days: carrier blocks get ported/reassigned slowly; 4 re-verifies/yr. */
export const CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function toE164Digits(phoneNumber: string): string {
  return phoneNumber.replace(/\D/g, "");
}

/** NPA-NXX-granular prefix: first 6 digits of the E.164 digit string. */
export function prefixOf(phoneNumber: string): string {
  return toE164Digits(phoneNumber).slice(0, 6);
}

export interface CachedPhoneIntel {
  prefix: string;
  isDisposable: boolean;
  lineType: PhoneLineType;
  confidence: number;
  source: "local-cache";
  confirmedAt: Date;
}

export async function getCachedPhoneIntel(
  phoneNumber: string
): Promise<CachedPhoneIntel | null> {
  const prefix = prefixOf(phoneNumber);
  const result = await pool.query(
    `SELECT prefix, is_disposable, line_type, confidence, confirmed_at
       FROM phone_intelligence_cache
      WHERE prefix = $1 AND expires_at > NOW()`,
    [prefix]
  );
  if (result.rows.length === 0) {
    return null;
  }
  const row = result.rows[0];
  return {
    prefix,
    isDisposable: Boolean(row.is_disposable),
    lineType: row.line_type as PhoneLineType,
    confidence: Number(row.confidence) || 0,
    source: "local-cache",
    confirmedAt: new Date(row.confirmed_at),
  };
}

export async function cachePhoneIntel(
  phoneNumber: string,
  verdict: Omit<PhoneIntelligenceResult, "source"> & { source?: string }
): Promise<void> {
  const prefix = prefixOf(phoneNumber);
  const source = verdict.source ?? "none";
  await pool.query(
    `INSERT INTO phone_intelligence_cache
       (prefix, is_disposable, line_type, confidence, source, confirmed_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW(), NOW() + ($6 || ' milliseconds')::interval)
     ON CONFLICT (prefix) DO UPDATE SET
       is_disposable = EXCLUDED.is_disposable,
       line_type = EXCLUDED.line_type,
       confidence = EXCLUDED.confidence,
       source = EXCLUDED.source,
       confirmed_at = EXCLUDED.confirmed_at,
       expires_at = EXCLUDED.expires_at`,
    [prefix, verdict.isDisposable, verdict.lineType, verdict.confidence, source, CACHE_TTL_MS]
  );
}