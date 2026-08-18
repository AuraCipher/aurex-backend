/**
 * Breach-check category contract.
 *
 * One shared interface every breach-check provider must satisfy. Callers
 * import `breachCheck` from ../microservices — never a provider file directly.
 */

export interface BreachCheckProvider {
  /**
   * True when the password has appeared in a known data breach.
   * Warn-allows (returns false) on upstream outage — never throws.
   */
  isBreached(password: string): Promise<boolean>;
}