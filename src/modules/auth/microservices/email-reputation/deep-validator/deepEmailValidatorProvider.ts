/**
 * Deep Email Validator — local (free) tier of the email-reputation chain.
 *
 * Runs regex, typo (mailcheck), disposable-domain (the SAME
 * disposable-email-domains list the legacy check used — identical coverage,
 * verified against the package dependency) and MX (DNS) checks. SMTP is
 * DISABLED by default: it opens a real connection to the target mail server,
 * adding seconds of latency and false "mailbox not found" verdicts from
 * greylisting servers. Opt in via EMAIL_REPUTATION_ENABLE_SMTP=true.
 *
 * Never throws. Returns null (inconclusive) on timeout/error — the hybrid
 * falls to the next tier. Never blocks on transient failures.
 */

import { validate } from "deep-email-validator";
import { config } from "../../../../../shared/config/config";

const LOCAL_TIMEOUT_MS = 1500;
const SMTP_TIMEOUT_MS = 10000;

export interface DeepEmailVerdict {
  isDisposable: boolean;
  regexValid: boolean;
  mxValid: boolean;
  typoClean: boolean;
}

export interface DeepEmailValidator {
  check(email: string): Promise<DeepEmailVerdict | null>;
}

export const deepEmailValidatorProvider: DeepEmailValidator = {
  async check(email: string) {
    try {
      const result = await Promise.race([
        validate({
          email,
          validateRegex: true,
          validateMx: true,
          validateTypo: true,
          validateDisposable: true,
          validateSMTP: config.email_reputation_enable_smtp,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("deep-email-validator timeout")),
            config.email_reputation_enable_smtp ? SMTP_TIMEOUT_MS : LOCAL_TIMEOUT_MS
          )
        ),
      ]);
      const v = result.validators;
      return {
        isDisposable: v.disposable?.valid === false,
        regexValid: v.regex?.valid === true,
        mxValid: v.mx?.valid === true,
        typoClean: v.typo?.valid !== false,
      };
    } catch {
      return null;
    }
  },
};