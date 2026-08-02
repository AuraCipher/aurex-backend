import disposableDomains from "disposable-email-domains";

/**
 * K-anonymity-free, in-memory disposable-email check.
 * The `disposable-email-domains` package ships a large list of known
 * disposable/throwaway email domains; we wrap it as a Set for O(1) lookups.
 */
const DOMAINS: ReadonlySet<string> = new Set(
  disposableDomains.map((d) => d.toLowerCase())
);

/**
 * True when `email`'s domain is a known disposable/throwaway domain.
 * Extracts the part after the last `@`.
 */
export function isDisposableEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at === -1) return false;
  const domain = email.slice(at + 1).toLowerCase();
  return DOMAINS.has(domain);
}