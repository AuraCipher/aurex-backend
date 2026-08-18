/**
 * CAPTCHA category contract.
 *
 * One shared interface every captcha provider must satisfy. Callers import
 * `captcha` from ../microservices — never a provider file directly.
 */

export interface CaptchaVerifyResult {
  success: boolean;
  errorCode:
    | "missing_token"
    | "invalid_token"
    | "expired_or_replayed_token"
    | "service_error"
    | null;
}

export interface CaptchaProvider {
  /**
   * Verify a client's challenge token. Never throws — network/service
   * failures resolve through the provider's fail-open policy.
   */
  verify(
    token: string | null | undefined,
    clientIp: string
  ): Promise<CaptchaVerifyResult>;
}