/**
 * phone-intelligence category root — hybrid detector.
 *
 * Chain per request: local cache hit (free, zero network) → Abstract Phone
 * Validation (primary API fallback, 1 req/sec spaced) → omkarcloud (secondary)
 * → clean degrade `{ isDisposable: false, lineType: "unknown",
 * confidence: 0, source: "none" }`. Every API verdict is written back to the
 * cache keyed by NPA-NXX prefix so repeat prefixes cost nothing.
 */

import {
  getCachedPhoneIntel,
  cachePhoneIntel,
} from "./local-cache/phoneCacheProvider";
import { abstractPhoneProvider } from "./abstract/abstractPhoneProvider";
import { omkarcloudPhoneProvider } from "./omkarcloud/omkarcloudProvider";
import type {
  PhoneIntelligenceProvider,
  PhoneIntelligenceResult,
  PhoneLineType,
} from "./contract";

const detector: PhoneIntelligenceProvider = {
  async check(phoneNumber: string): Promise<PhoneIntelligenceResult> {
    const cached = await getCachedPhoneIntel(phoneNumber);
    if (cached) {
      return {
        isDisposable: cached.isDisposable,
        lineType: cached.lineType as PhoneLineType,
        confidence: cached.confidence,
        source: "local-cache",
      };
    }
    // Cache miss → Abstract primary. A valid "abstract" answer (positive OR
    // valid negative) short-circuits; "none" = unavailable → omkarcloud.
    const abstract = await abstractPhoneProvider.check(phoneNumber);
    if (abstract.source === "abstract") {
      await cachePhoneIntel(phoneNumber, abstract);
      return abstract;
    }
    const omkarcloud = await omkarcloudPhoneProvider.check(phoneNumber);
    if (omkarcloud.source === "omkarcloud") {
      await cachePhoneIntel(phoneNumber, omkarcloud);
      return omkarcloud;
    }
    return { isDisposable: false, lineType: "unknown", confidence: 0, source: "none" };
  },
};

export const phoneIntelligence: PhoneIntelligenceProvider = detector;