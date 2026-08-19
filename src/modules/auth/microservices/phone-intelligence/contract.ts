/**
 * Phone-intelligence category contract.
 *
 * One shared interface every phone-intelligence provider must satisfy. The
 * hybrid root (`phoneIntelligence` in ../microservices) checks the local
 * self-learning cache first (free, zero network), then falls back to the
 * Abstract Phone Intelligence → omkarcloud API chain on a cache miss.
 *
 * NOTE (verified against live provider docs): Abstract's Phone Intelligence
 * API exposes `phone_carrier.line_type` (mobile/landline/voip/toll_free/
 * personal/pager/unknown) plus explicit `phone_validation.is_voip` and
 * `phone_risk.is_disposable` flags — Abstract CAN contribute positive
 * disposable verdicts (confidence 1.0). The omkarcloud provider remains the
 * secondary fallback and confirms `voip` line types independently.
 */

export type PhoneLineType = "mobile" | "landline" | "voip" | "unknown";

export interface PhoneIntelligenceResult {
  /** True when the number is believed disposable / VOIP / temporary. */
  isDisposable: boolean;
  /** Line classification; "unknown" when the provider has no signal. */
  lineType: PhoneLineType;
  /** 0..1 signal strength (1.0 for API-confirmed positives). */
  confidence: number;
  /** Which layer produced the verdict (none = no signal / not configured). */
  source: "local-cache" | "abstract" | "omkarcloud" | "none";
}

export interface PhoneIntelligenceProvider {
  /** Never throws — every failure degrades to the "none" result. */
  check(phoneNumber: string): Promise<PhoneIntelligenceResult>;
}