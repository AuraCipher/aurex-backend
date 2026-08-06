import nodemailer from "nodemailer";
import { config } from "./config";

/** How OTP emails are delivered: console (dev log) or smtp (real transport). */
export type EmailDeliveryMode = "console" | "smtp";

/**
 * Deliver a verification code to `email`.
 *
 * console mode: logs a `[MAIL-CONSOLE] to=<email> otp=<code>` line so the code
 * is visible during development without any transport.
 *
 * smtp mode: builds a nodemailer transport from SMTP_HOST/PORT/USER/PASS and
 * sends a real message. Throws a clear error when smtp mode is configured but
 * credentials are missing.
 */
export async function sendOtp(email: string, code: string): Promise<void> {
  const mode = config.email_delivery_mode as EmailDeliveryMode;

  if (mode === "console") {
    console.log(`[MAIL-CONSOLE] to=<${email}> otp=<${code}>`);
    return;
  }

  const host = config.smtp_host;
  const user = config.smtp_user;
  const pass = config.smtp_pass;
  if (!host || !user || !pass) {
    throw new Error(
      "SMTP email delivery requires EMAIL_DELIVERY_MODE=smtp together with SMTP_HOST, SMTP_USER and SMTP_PASS"
    );
  }

  const transport = nodemailer.createTransport({
    host,
    port: config.smtp_port,
    secure: config.smtp_port === 465,
    auth: { user, pass },
  });

  await transport.sendMail({
    from: config.email_from,
    to: email,
    subject: "Your Aurex verification code",
    text: `Your Aurex verification code is ${code}. It expires in ${config.otp_ttl_minutes} minutes.`,
  });
}

/**
 * Deliver a free-form notification/alert email (new-device sign-in alerts,
 * impossible-travel warnings, trust-this-device links). Sibling to `sendOtp`:
 * shares the exact console/smtp machinery but takes an explicit subject + body,
 * so callers can email richer messages without touching `sendOtp`'s contract.
 *
 * console mode: logs `[MAIL-CONSOLE] to=<...> subject=<...> text=<...>`.
 * smtp mode: real nodemailer message (same from-address, credentials).
 */
export async function sendNotificationEmail(
  email: string,
  subject: string,
  text: string
): Promise<void> {
  const mode = config.email_delivery_mode as EmailDeliveryMode;

  if (mode === "console") {
    console.log(`[MAIL-CONSOLE] to=<${email}> subject=<${subject}> text=<${text}>`);
    return;
  }

  const host = config.smtp_host;
  const user = config.smtp_user;
  const pass = config.smtp_pass;
  if (!host || !user || !pass) {
    throw new Error(
      "SMTP email delivery requires EMAIL_DELIVERY_MODE=smtp together with SMTP_HOST, SMTP_USER and SMTP_PASS"
    );
  }

  const transport = nodemailer.createTransport({
    host,
    port: config.smtp_port,
    secure: config.smtp_port === 465,
    auth: { user, pass },
  });

  await transport.sendMail({
    from: config.email_from,
    to: email,
    subject,
    text,
  });
}