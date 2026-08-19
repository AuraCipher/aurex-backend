/**
 * Email-reputation contract — shared by every provider in this category.
 *
 * Chain: Deep Email Validator (local: regex/typo/disposable/MX) → Abstract
 * Email Reputation API (fallback for inconclusive local results) → the
 * legacy domain-list-only check (exact pre-Prompt-17 behavior).
 */

export type EmailReputationSource =
  | "deep-validator"
  | "abstract"
  | "domain-list-only";

export interface EmailReputationResult {
  isDisposable: boolean;
  isValid: boolean;
  deliverabilityScore: number | null;
  source: EmailReputationSource;
}

export interface EmailReputationProvider {
  check(email: string): Promise<EmailReputationResult>;
}