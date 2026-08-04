import https from "https";
import { config } from "./config";

/** How phone OTPs are delivered: console (dev log) or twilio (real SMS). */
export type SmsDeliveryMode = "console" | "twilio";

/**
 * Deliver a verification code to `phone` (E.164, e.g. +923001234567).
 *
 * console mode: logs a `[SMS-CONSOLE] to=<phone> otp=<code>` line so the code is
 * visible during development without any SMS provider.
 *
 * twilio mode: POSTs to the Twilio Messages REST API via core `https` (no extra
 * dependency) using TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER.
 * Throws a clear error when twilio mode is configured but credentials are missing.
 */
export async function sendSms(phone: string, code: string): Promise<void> {
  const mode = config.sms_delivery_mode as SmsDeliveryMode;

  if (mode === "console") {
    console.log(`[SMS-CONSOLE] to=<${phone}> otp=<${code}>`);
    return;
  }

  const sid = config.twilio_account_sid;
  const token = config.twilio_auth_token;
  const from = config.twilio_from_number;
  if (!sid || !token || !from) {
    throw new Error(
      "Twilio SMS delivery requires SMS_DELIVERY_MODE=twilio together with TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER"
    );
  }

  const form = new URLSearchParams();
  form.set("From", from);
  form.set("To", phone);
  form.set(
    "Body",
    `Your Aurex verification code is ${code}. It expires in ${config.otp_ttl_minutes} minutes.`
  );

  await postForm(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    form,
    sid,
    token
  );
}

/** Minimal form-encoded HTTPS POST via Node core — no new dependency. */
function postForm(
  url: string,
  form: URLSearchParams,
  user: string,
  pass: string
): Promise<void> {
  const body = form.toString();
  const target = new URL(url);
  return new Promise<void>((resolve, reject) => {
    const req = https.request(
      {
        hostname: target.hostname,
        port: target.port || 443,
        path: target.pathname + target.search,
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve();
          } else {
            reject(
              new Error(`Twilio SMS send failed with status ${res.statusCode}: ${data}`)
            );
          }
        });
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}