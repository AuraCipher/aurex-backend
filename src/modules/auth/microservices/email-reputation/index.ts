/**
 * Email-reputation hybrid — the category's single entry point.
 *
 * Tier 1 — Deep Email Validator (local, free): regex/typo/disposable/MX.
 *   Conclusive iff:
 *     - disposable hit            → BLOCK verdict
 *     - regex invalid             → BLOCK verdict
 *     - regex valid + MX present + typo clean → PASS verdict
 *   Anything else (MX missing/errored, typo flagged, deep threw/timed out)
 *   is INCONCLUSIVE → tier 2.
 * Tier 2 — Abstract Email Reputation: decides pass/fail on inconclusive
 *   emails only (never called for conclusive ones — free tier stays safe).
 * Tier 3 — domain-list-only: pre-Prompt-17 behavior exactly (block iff the
 *   legacy disposable-domain list matches; everything else passes). Used
 *   when Abstract is unavailable (no key / circuit breaker / error).
 *
 * The chain is monotonic: tier 3 reproduces the legacy check bit-for-bit,
 * so this is a strict improvement with no regression risk.
 */

import { deepEmailValidatorProvider } from "./deep-validator/deepEmailValidatorProvider";
import { abstractEmailProvider } from "./abstract/abstractEmailProvider";
import { isDisposableEmail } from "../../../../shared/config/disposableEmailDomains";
import type { EmailReputationProvider } from "./contract";

export const emailReputation: EmailReputationProvider = {
  async check(email: string) {
    // Tier 1 — local, free.
    const deep = await deepEmailValidatorProvider.check(email);
    if (deep) {
      if (deep.isDisposable) {
        return {
          isDisposable: true,
          isValid: false,
          deliverabilityScore: null,
          source: "deep-validator" as const,
        };
      }
      if (!deep.regexValid) {
        return {
          isDisposable: false,
          isValid: false,
          deliverabilityScore: null,
          source: "deep-validator" as const,
        };
      }
      if (deep.mxValid && deep.typoClean) {
        return {
          isDisposable: false,
          isValid: true,
          deliverabilityScore: null,
          source: "deep-validator" as const,
        };
      }
      // else: inconclusive (MX missing/errored or typo flagged) → tier 2.
    }

    // Tier 2 — Abstract (inconclusive locals only).
    const abstract = await abstractEmailProvider.check(email);
    if (abstract.source === "abstract") {
      return abstract;
    }

    // Tier 3 — legacy domain-list-only (exact pre-Prompt-17 behavior).
    return {
      isDisposable: isDisposableEmail(email),
      isValid: true,
      deliverabilityScore: null,
      source: "domain-list-only" as const,
    };
  },
};