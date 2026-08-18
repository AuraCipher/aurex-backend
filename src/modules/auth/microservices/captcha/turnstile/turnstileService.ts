import crypto from "crypto";
import { config } from "../../../../../shared/config/config";
import type { CaptchaProvider } from "../contract";

/**
 * Cloudflare Turnstile server-side verification (Phase D).
 * Never throws. Network/service failures honour config.captcha_fail_open.
 */

export interface TurnstileVerifyResult {
  success: boolean;
  errorCode:
    | "missing_token"
    | "invalid_token"
    | "expired_or_replayed_token"
    | "service_error"
    | null;
}

interface TurnstileApiResponse {
  success?: boolean;
  action?: string;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(
  token: string | undefined | null,
  clientIp: string
): Promise<TurnstileVerifyResult> {
  if (token === null || token === undefined || token.trim() === "") {
    return { success: false, errorCode: "missing_token" };
  }

  try {
    const idempotencyKey = crypto.randomUUID();
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: config.turnstile_secret_key,
          response: token,
          remoteip: clientIp,
          idempotency_key: idempotencyKey,
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Turnstile HTTP error ${response.status}`);
    }

    const data = (await response.json()) as TurnstileApiResponse;

    if (data.action && data.action !== "" && data.action !== "login") {
      return { success: false, errorCode: "invalid_token" };
    }

    if (data.success === true) {
      return { success: true, errorCode: null };
    }

    const codes: string[] = data["error-codes"] ?? [];
    if (codes.includes("timeout-or-duplicate")) {
      return { success: false, errorCode: "expired_or_replayed_token" };
    }
    if (
      codes.includes("missing-input-response") ||
      codes.includes("missing-input-secret")
    ) {
      return { success: false, errorCode: "missing_token" };
    }
    if (codes.includes("internal-error")) {
      if (config.captcha_fail_open) {
        return { success: true, errorCode: null };
      }
      return { success: false, errorCode: "service_error" };
    }
    return { success: false, errorCode: "invalid_token" };
  } catch (err) {
    console.error(
      "[captcha] Turnstile verification failed:",
      err instanceof Error ? err.message : String(err)
    );
    if (config.captcha_fail_open) {
      return { success: true, errorCode: null };
    }
    return { success: false, errorCode: "service_error" };
  }
}

/**
 * Cloudflare Turnstile provider instance satisfying the captcha category
 * contract.
 */
export const turnstileCaptchaProvider: CaptchaProvider = {
  verify: verifyTurnstileToken,
};
