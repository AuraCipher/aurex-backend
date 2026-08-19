/**
 * omkarcloud carrier-lookup API — secondary phone-intelligence fallback.
 * Only called when Abstract is unavailable / rate-limited / quota-exhausted.
 *
 * Contract (verified against the repo README + live API):
 *   GET https://carrier-lookup-api.omkar.cloud/lookup?phone=+<e164>
 *   Header: API-Key: <KEY>
 *   200 → { is_valid_number, line_type, carrier, phone_number, ... }
 *   Live line_type vocabulary includes "mobile", "landline", "voip",
 *   "fixedvoip" and more — any *voip variant is the disposable signal.
 *   401 invalid key; 429 rate limit.
 *
 * THIS provider is the only source of the disposable positive: line_type
 * "voip" is the temp-number signal (their docs: "fraudsters use disposable
 * VoIP numbers to create fake accounts"). Never throws; no key → "none".
 */

import { config } from "../../../../../shared/config/config";

let callCount = 0;

export function getOmkarcloudCallCount(): number {
  return callCount;
}

export interface OmkarcloudDetector {
  check(phoneNumber: string): Promise<{
    isDisposable: boolean;
    lineType: "mobile" | "landline" | "voip" | "unknown";
    confidence: number;
    source: "omkarcloud" | "none";
  }>;
}

export const omkarcloudPhoneProvider: OmkarcloudDetector = {
  async check(phoneNumber: string) {
    const key = config.omkarcloud_api_key;
    if (!key) {
      return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
    }
    try {
      const digits = phoneNumber.replace(/\D/g, "");
      callCount += 1;
      const res = await fetch(
        `https://carrier-lookup-api.omkar.cloud/lookup?phone=${encodeURIComponent(
          "+" + digits
        )}`,
        { headers: { "API-Key": key } }
      );
      if (!res.ok) {
        return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
      }
      const body = (await res.json()) as {
        line_type?: unknown;
        is_valid_number?: unknown;
      };
      const raw = typeof body.line_type === "string" ? body.line_type.toLowerCase() : "";
      const isVoip = raw === "voip" || raw === "fixedvoip" || raw.endsWith("voip");
      const lineType: "mobile" | "landline" | "voip" | "unknown" = isVoip
        ? "voip"
        : raw === "mobile"
          ? "mobile"
          : raw === "landline"
            ? "landline"
            : "unknown";
      const valid = body.is_valid_number === true;
      return {
        isDisposable: isVoip,
        lineType,
        confidence: isVoip ? 1 : valid && lineType !== "unknown" ? 0.5 : 0,
        source: "omkarcloud" as const,
      };
    } catch {
      return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
    }
  },
};