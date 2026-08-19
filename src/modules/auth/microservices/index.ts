/**
 * Auth microservices — single exposing point for every third-party
 * integration category (geoip, captcha, breach-check).
 *
 * Callers MUST import only from this module — never reach into a provider
 * folder directly. Swapping a provider = new provider folder + one line
 * here; nothing else in the codebase changes.
 */

import { maxmindGeoIpProvider } from "./geoip/maxmind/geoService";
import { turnstileCaptchaProvider } from "./captcha/turnstile/turnstileService";
import { hibpBreachCheckProvider } from "./breach-check/hibp/pwnedPasswords";
import { vpnDetector as vpnDetectorInstance } from "./vpn-detection";
import { phoneIntelligence as phoneIntelligenceInstance } from "./phone-intelligence";
import { emailReputation as emailReputationInstance } from "./email-reputation";
import type { GeoIpProvider } from "./geoip/contract";
import type { CaptchaProvider } from "./captcha/contract";
import type { BreachCheckProvider } from "./breach-check/contract";
import type { VpnDetector } from "./vpn-detection/contract";
import type { PhoneIntelligenceProvider } from "./phone-intelligence/contract";
import type { EmailReputationProvider } from "./email-reputation/contract";

/** GeoIP resolution (MaxMind GeoLite2). */
export const geoip: GeoIpProvider = maxmindGeoIpProvider;

/** CAPTCHA verification (Cloudflare Turnstile). */
export const captcha: CaptchaProvider = turnstileCaptchaProvider;

/** Breach check (HaveIBeenPwned k-anonymity range API). */
export const breachCheck: BreachCheckProvider = hibpBreachCheckProvider;

/**
 * VPN detection — hybrid: local X4BNet CIDR list first, ProxyCheck.io primary
 * API fallback, Abstract API secondary (both self-degrade when keys are absent).
 */
export const vpnDetector: VpnDetector = vpnDetectorInstance;

/**
 * Phone intelligence — hybrid: self-learning local cache first (free), then
 * Abstract Phone Intelligence (primary; voip/disposable/risk signals),
 * omkarcloud (secondary voip/disposable confirmation). Non-blocking signal —
 * log-only for now.
 */
export const phoneIntelligence: PhoneIntelligenceProvider = phoneIntelligenceInstance;

/**
 * Email reputation — hybrid: Deep Email Validator (local) first, Abstract
 * Email Reputation for inconclusive results, legacy domain-list-only as the
 * guaranteed degrade path (exact pre-Prompt-17 behavior).
 */
export const emailReputation: EmailReputationProvider = emailReputationInstance;

// Contract types (for callers that need the shapes, e.g. trustedDeviceService).
export type { GeoLookup, GeoIpProvider } from "./geoip/contract";
export type {
  CaptchaVerifyResult,
  CaptchaProvider,
} from "./captcha/contract";
export type { BreachCheckProvider } from "./breach-check/contract";
export type {
  VpnDetector,
  VpnDetectionResult,
} from "./vpn-detection/contract";
export type {
  PhoneIntelligenceProvider,
  PhoneIntelligenceResult,
  PhoneLineType,
} from "./phone-intelligence/contract";
export type {
  EmailReputationProvider,
  EmailReputationResult,
  EmailReputationSource,
} from "./email-reputation/contract";