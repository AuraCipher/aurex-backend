import { config } from "./config";

/**
 * Production startup gate.
 *
 * `getRequiredEnv` already fails loudly when a secret is MISSING. This closes the
 * next failure mode: a secret that is PRESENT but worthless (too short, or still
 * a copied dev/example value), and a security feature that is silently inert
 * because its delivery mode was never switched off the development default.
 *
 * Only runs when `NODE_ENV=production`. Development and test boot untouched.
 *
 * Every check is evaluated before anything is thrown, so an operator sees the
 * COMPLETE list of problems in one boot attempt instead of fixing them one
 * restart at a time.
 */

/** 256 bits. A shorter secret is not a credible HMAC/session key. */
export const MIN_SECRET_BYTES = 32;

/**
 * Values shipped in docs, .env.example, or the test harness. Any secret equal to
 * one of these is public knowledge by definition.
 */
const KNOWN_DEFAULT_SECRETS = new Set(
  [
    "dev-internal-key",
    "test-jwt-secret-for-testing-only",
    "test-cookie-secret",
    "test-internal-key",
    "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd",
    "changeme",
    "change-me",
    "secret",
    "supersecret",
    "password",
    "your-secret-here",
    "your-secret-key",
  ].map((v) => v.toLowerCase())
);

/**
 * Substrings that mark a value as a placeholder rather than a generated secret.
 * Checked case-insensitively against the whole value.
 */
const PLACEHOLDER_MARKERS = [
  "dev-",
  "-dev",
  "test-",
  "-test",
  "changeme",
  "change-me",
  "example",
  "placeholder",
  "insecure",
  "todo",
  "xxxx",
];

/** True when `value` is a known default, or looks like a placeholder. */
export function isKnownDefaultSecret(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 0) return false;
  if (KNOWN_DEFAULT_SECRETS.has(normalized)) return true;
  return PLACEHOLDER_MARKERS.some((marker) => normalized.includes(marker));
}

/**
 * Collect every production-readiness violation. Returns an empty array outside
 * production, or when the configuration is clean.
 *
 * Exported separately from the asserting wrapper so it is directly testable
 * without catching a throw.
 */
export function collectProductionConfigErrors(): string[] {
  if (config.nodeEnv !== "production") return [];

  const errors: string[] = [];

  // ── 1. Secret strength ─────────────────────────────────────────────────────
  // VAULT_ENCRYPTION_KEY is excluded here: it is a 64-char hex key whose length
  // is already enforced by AES-256-GCM itself (a wrong length throws at the
  // first encrypt), so a second, weaker check would only add noise.
  const secrets: { name: string; value: string | undefined }[] = [
    { name: "JWT_SECRET", value: config.jwt_secret },
    { name: "COOKIE_SECRET", value: config.cookie_secret },
    { name: "INTERNAL_API_KEY", value: config.internal_api_key },
  ];

  for (const secret of secrets) {
    // COOKIE_SECRET is optional; only judge it when it is actually set.
    if (secret.value === undefined || secret.value === "") continue;

    const bytes = Buffer.byteLength(secret.value, "utf8");
    if (bytes < MIN_SECRET_BYTES) {
      errors.push(
        `${secret.name} is ${bytes} bytes — production requires at least ${MIN_SECRET_BYTES} bytes (256 bits). ` +
          `Generate one with: openssl rand -hex 32`
      );
    }

    if (isKnownDefaultSecret(secret.value)) {
      errors.push(
        `${secret.name} still holds a known-default / development placeholder value. ` +
          `Rotate it to a freshly generated secret.`
      );
    }
  }

  if (isKnownDefaultSecret(config.vault_encryption_key)) {
    errors.push(
      "VAULT_ENCRYPTION_KEY still holds the documented example key. Every stored vault " +
        "password would be decryptable by anyone with the docs. Generate one with: openssl rand -hex 32"
    );
  }

  // ── 2. TRUST_PROXY must be an explicit decision ────────────────────────────
  // Unset means "do not trust X-Forwarded-For", which is the SAFE default but
  // silently wrong behind a reverse proxy: every client IP collapses to the
  // proxy's address, so rate-limit buckets, GeoIP and impossible-travel all key
  // on one value. Both answers are legitimate; guessing is not.
  const trustProxyRaw = process.env.TRUST_PROXY;
  if (trustProxyRaw === undefined || trustProxyRaw.trim() === "") {
    errors.push(
      "TRUST_PROXY is not set. Production requires an explicit decision: TRUST_PROXY=1 when " +
        "running behind a reverse proxy that overwrites X-Forwarded-For, or TRUST_PROXY=0 when " +
        "the process is directly exposed. Leaving it unset makes every client IP resolve to the " +
        "proxy, silently breaking per-IP rate limits, GeoIP and impossible-travel detection."
    );
  } else if (!["0", "1"].includes(trustProxyRaw.trim())) {
    errors.push(
      `TRUST_PROXY must be exactly "0" or "1" (got "${trustProxyRaw}"). Any other value is ` +
        `treated as 0, which would silently disable proxy awareness.`
    );
  }

  // ── 3. Delivery modes that silently disable security features ──────────────
  // JUDGMENT: these BLOCK production startup rather than only warning.
  //
  // `console` email is not a degraded delivery path, it is a non-delivery path:
  // every OTP, every new-device alert and every password-recovery link is
  // written to stdout and never reaches the user. That simultaneously breaks the
  // flows and leaks live credentials into whatever aggregates the logs. The same
  // reasoning applies to `console` SMS and the phone-verification OTP.
  //
  // A warning is the wrong tool here precisely BECAUSE the failure is silent:
  // warnings scroll past, and the feature appears to work in every test that
  // reads the log. Blocking makes the choice conscious.
  if (config.email_delivery_mode === "console") {
    errors.push(
      'EMAIL_DELIVERY_MODE is "console" — every OTP, security alert and password-recovery link ' +
        "would be printed to stdout and never delivered, breaking those flows while leaking live " +
        'credentials into the logs. Set EMAIL_DELIVERY_MODE=smtp and provide SMTP credentials.'
    );
  }

  if (config.email_delivery_mode === "smtp" && (!config.smtp_host || !config.smtp_user)) {
    errors.push(
      "EMAIL_DELIVERY_MODE=smtp but SMTP_HOST and/or SMTP_USER are not set — email delivery " +
        "would fail at the first send."
    );
  }

  if (config.sms_delivery_mode === "console") {
    errors.push(
      'SMS_DELIVERY_MODE is "console" — the registration phone-verification OTP would be printed ' +
        "to stdout instead of sent, making the phone step a no-op that anyone reading the logs can " +
        'complete. Set SMS_DELIVERY_MODE=twilio and provide Twilio credentials.'
    );
  }

  if (
    config.sms_delivery_mode === "twilio" &&
    (!config.twilio_account_sid || !config.twilio_auth_token || !config.twilio_from_number)
  ) {
    errors.push(
      "SMS_DELIVERY_MODE=twilio but TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER " +
        "are incomplete — the phone step would fail at the first send."
    );
  }

  // Recovery / trust-device emails embed this base URL. The localhost default is
  // fine in development; in production it would silently ship broken links with
  // no error anywhere in the send path.
  const publicBase = config.backend_public_base_url.trim().toLowerCase();
  if (
    !publicBase ||
    publicBase.includes("localhost") ||
    publicBase.includes("127.0.0.1") ||
    !/^https:\/\//.test(publicBase)
  ) {
    errors.push(
      `BACKEND_PUBLIC_BASE_URL is "${config.backend_public_base_url}" — recovery and ` +
        "device-trust emails would embed a non-public or non-HTTPS link. Set it to the " +
        "real public HTTPS origin (e.g. https://api.example.com)."
    );
  }

  // GeoIP absence degrades the geo layer to "location unknown", which disables
  // impossible-travel detection WITHOUT failing any login — exactly the kind of
  // invisible regression this gate exists to catch. The escape hatch is the knob
  // that already exists: LOGIN_DEVICE_MEMORY_ENABLED=0 turns the whole
  // device-memory layer off deliberately, and then a missing GeoIP database is a
  // consequence of a conscious choice rather than an oversight, so it only warns.
  if (!config.geoip_mmdb_path) {
    if (config.login_device_memory_enabled) {
      errors.push(
        "GEOIP_MMDB_PATH is not set while the login device-memory layer is ENABLED. Geo lookups " +
          "would silently return 'location unknown', disabling impossible-travel detection with no " +
          "error anywhere. Run `npm run geoip:init` and set GEOIP_MMDB_PATH, or set " +
          "LOGIN_DEVICE_MEMORY_ENABLED=0 to disable the layer deliberately."
      );
    } else {
      console.warn(
        "[startup] WARNING: GEOIP_MMDB_PATH is unset and LOGIN_DEVICE_MEMORY_ENABLED=0 — " +
          "impossible-travel detection and new-device step-up are OFF by explicit configuration."
      );
    }
  }

  // ── 4. Session ceiling sanity ──────────────────────────────────────────────
  // An absolute ceiling below the sliding idle window would make the ceiling the
  // only thing that ever fires, which is almost certainly a misconfiguration.
  if (config.session_absolute_max_seconds < config.session_ttl_seconds) {
    errors.push(
      `SESSION_ABSOLUTE_MAX_DAYS (${config.session_absolute_max_seconds / 86400}d) is shorter than ` +
        `SESSION_TTL_DAYS (${config.session_ttl_seconds / 86400}d). The absolute ceiling must be the ` +
        `outer bound, not the inner one.`
    );
  }

  return errors;
}

/**
 * Fail loudly, before any socket is opened, when production configuration is not
 * safe. Mirrors the `getRequiredEnv` / `loadMtlsServerCerts` fail-loud contract:
 * throw with an actionable message and let the caller exit non-zero.
 */
export function assertProductionConfig(): void {
  const errors = collectProductionConfigErrors();
  if (errors.length === 0) return;

  const banner = "═".repeat(72);
  const body = errors.map((e, i) => `  ${i + 1}. ${e}`).join("\n\n");

  throw new Error(
    `\n${banner}\n` +
      `REFUSING TO START IN PRODUCTION — ${errors.length} configuration problem(s)\n` +
      `${banner}\n\n${body}\n\n${banner}\n`
  );
}
