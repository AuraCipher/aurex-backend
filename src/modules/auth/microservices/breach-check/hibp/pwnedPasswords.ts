import crypto from "crypto";
import type { BreachCheckProvider } from "../contract";

/**
 * Local sha1 hex digest (uppercase) — used for the HIBP k-anonymity lookup.
 */
export function sha1(input: string): string {
  return crypto.createHash("sha1").update(input).digest("hex").toUpperCase();
}

const HIBP_RANGE = (prefix: string): string =>
  `https://api.pwnedpasswords.com/range/${prefix}`;
const HIBP_USER_AGENT = "aurex-backend";
const HIBP_TIMEOUT_MS = 5000;

/**
 * Check whether a password has appeared in a known data breach via the
 * HaveIBeenPwned k-anonymity range API (no full password ever leaves the host).
 *
 * sha1(password) -> first 5 hex chars are sent; the suffix is matched locally
 * against the returned range. On an HIBP outage/failure this warn-allows
 * (returns false) so registration is not blocked by an upstream dependency.
 */
export async function isBreached(password: string): Promise<boolean> {
  const hash = sha1(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);

  let response: Response;
  try {
    response = await fetch(HIBP_RANGE(prefix), {
      headers: { "User-Agent": HIBP_USER_AGENT },
      signal: AbortSignal.timeout(HIBP_TIMEOUT_MS),
    });
  } catch {
    // Network / timeout outage -> warn-allow.
    return false;
  }

  if (!response.ok) {
    // Non-200 (e.g. 429/5xx) -> warn-allow.
    return false;
  }

  const body = await response.text();
  return body.split(/\r?\n/).some((line) => {
    const [suffixCandidate] = line.split(":");
    return suffixCandidate?.toUpperCase() === suffix;
  });
}
/**
 * HaveIBeenPwned provider instance satisfying the breach-check category
 * contract.
 */
export const hibpBreachCheckProvider: BreachCheckProvider = {
  isBreached,
};
