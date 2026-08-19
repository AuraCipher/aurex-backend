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
import type { GeoIpProvider } from "./geoip/contract";
import type { CaptchaProvider } from "./captcha/contract";
import type { BreachCheckProvider } from "./breach-check/contract";
import type { VpnDetector } from "./vpn-detection/contract";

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