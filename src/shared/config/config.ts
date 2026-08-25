import { config as conf } from "dotenv";

conf();

export const getRequiredEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

/**
 * Parse a positive integer env knob. NaN / non-positive values fall back to the
 * default rather than silently disabling the feature that consumes them (a
 * SESSION_ABSOLUTE_MAX_DAYS=abc would otherwise make the absolute ceiling a
 * permanent no-op, and ORPHAN_RETENTION_HOURS=-5 would delete live rows).
 */
const positiveIntEnv = (key: string, fallback: number): number => {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    console.warn(
      `[config] ${key}="${raw}" is not a positive integer — using default ${fallback}`
    );
    return fallback;
  }
  return parsed;
};

/**
 * Non-negative integer env knob (0 is a legitimate "no grace" value).
 */
const nonNegativeIntEnv = (key: string, fallback: number): number => {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    console.warn(
      `[config] ${key}="${raw}" is not a non-negative integer — using default ${fallback}`
    );
    return fallback;
  }
  return parsed;
};

const _config = {
  port: process.env.PORT || "9000",
  database_url: getRequiredEnv("DATABASE_URL"),
  nodeEnv: process.env.NODE_ENV || "development",
  jwt_secret: getRequiredEnv("JWT_SECRET"),
  cookie_secret: process.env.COOKIE_SECRET,
  cors_origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  // 32-byte hex key for AES-256-GCM encryption in the vault/password manager
  vault_encryption_key: getRequiredEnv("VAULT_ENCRYPTION_KEY"),
  // FastAPI AI service URL — the gateway proxies chat requests here
  ai_service_url: getRequiredEnv("AI_SERVICE_URL"),

  // Service-to-service auth
  service_auth_token_expiry_sec: parseInt(process.env.SERVICE_AUTH_TOKEN_EXPIRY_SEC || "60", 10),
  // REQUIRED — no default. Guards POST /api/v1/internal/token (and /health).
  // A hardcoded fallback would let anyone mint impersonation capability tokens,
  // so we fail loudly at startup when this is unset (mirroring the RS256-key
  // fail-loud pattern for DATABASE_URL/JWT_SECRET/VAULT_ENCRYPTION_KEY).
  internal_api_key: getRequiredEnv("INTERNAL_API_KEY"),
  // Client IPs permitted to mint capability tokens. The AI service is
  // co-located, so default to loopback only (IPv4 and IPv6 forms). Env value:
  // comma-separated IPs. Matched against req.ip (honours TRUST_PROXY per the
  // module rule). Read-only at runtime.
  internal_ip_allowlist: new Set(
    (process.env.INTERNAL_IP_ALLOWLIST || "127.0.0.1,::1,::ffff:127.0.0.1")
      .split(",").map((s) => s.trim()).filter(Boolean)
  ),
  // Legitimate capability-token scope prefixes, overridable via env
  // (comma-separated). Empty = fall back to the hardcoded allowlist embedded
  // in the service-auth scope helper. Requested scopes outside it are rejected
  // with 403, killing the impl-personation vector C1.
  internal_token_scope_allowlist: (process.env.INTERNAL_TOKEN_SCOPE_ALLOWLIST || "")
    .split(",").map((s) => s.trim()).filter(Boolean),
  // Dedicated limiter for POST /api/v1/internal/token (per IP). Kept separate
  // from the shared API limiter so the health endpoint is never throttled.
  internal_token_rate_limit_max: parseInt(process.env.INTERNAL_TOKEN_RATE_LIMIT_MAX || "60", 10),
  internal_token_rate_limit_window_ms: parseInt(process.env.INTERNAL_TOKEN_RATE_LIMIT_WINDOW_MS || "60000", 10),
  audit_log_dir: process.env.AUDIT_LOG_DIR || "./logs/audit",
  cert_dir: process.env.CERT_DIR || "./certs",
  nonce_cleanup_interval: parseInt(process.env.NONCE_CLEANUP_INTERVAL_MS || "300000", 10),

  // ── better-auth session lifetime (sliding window + absolute ceiling) ────────
  // better-auth's own defaults (expiresIn 7d / updateAge 1d) were previously
  // inherited implicitly. They are now EXPLICIT so the policy is reviewable, and
  // an absolute ceiling is layered on top (better-auth has no native option for
  // one), because a purely sliding window means a session touched at least once
  // per idle-window lives forever — including a stolen one.
  //
  // session_ttl_seconds   — IDLE window. A session unused for this long dies.
  // session_update_age_seconds — how often the idle window is actually pushed
  //   forward (better-auth only rewrites `expiresAt` once per this interval, so
  //   every authenticated request does not cost a session UPDATE).
  // session_absolute_max_seconds — HARD ceiling measured from session creation.
  //   Never extended by activity; enforced by jwtTokenVerifier and swept by the
  //   orphan-cleanup scheduler. Re-authentication is mandatory past this point.
  session_ttl_seconds: positiveIntEnv("SESSION_TTL_DAYS", 7) * 86400,
  session_update_age_seconds: positiveIntEnv("SESSION_UPDATE_AGE_HOURS", 24) * 3600,
  session_absolute_max_seconds: positiveIntEnv("SESSION_ABSOLUTE_MAX_DAYS", 30) * 86400,

  // ── Orphaned-row TTL sweeps ─────────────────────────────────────────────────
  // Lazy per-request expiry checks reject expired rows but never DELETE them, so
  // abandoned registration_sessions / unconsumed OTPs and one-shot tokens grow
  // forever. A periodic sweep (same setInterval shape as startNonceCleanup)
  // reclaims them. The retention grace keeps a dead row around briefly so an
  // in-flight request still gets its precise "expired" error code instead of a
  // confusing "not found".
  orphan_cleanup_interval: positiveIntEnv("ORPHAN_CLEANUP_INTERVAL_MS", 3600000),
  orphan_retention_hours: nonNegativeIntEnv("ORPHAN_RETENTION_HOURS", 24),
  // RS256 key paths (required — service-auth fails loudly at startup if keys are missing)
  service_auth_private_key_path: process.env.SERVICE_AUTH_PRIVATE_KEY_PATH || "./certs/service-auth-private.pem",
  service_auth_public_key_path: process.env.SERVICE_AUTH_PUBLIC_KEY_PATH || "./certs/service-auth-public.pem",
  // Internal HTTPS listener port for service-to-service mTLS (AI service connects here)
  mtls_internal_port: parseInt(process.env.MTLS_INTERNAL_PORT || "9443", 10),
  // mTLS transport cert paths (required — the internal listener fails loudly
  // at startup if any are missing). Follow the RS256 key-path pattern above.
  mtls_ca_path: process.env.MTLS_CA_PATH || "./certs/ca.pem",
  mtls_server_cert_path: process.env.MTLS_SERVER_CERT_PATH || "./certs/node-server.pem",
  mtls_server_key_path: process.env.MTLS_SERVER_KEY_PATH || "./certs/node-server-key.pem",
  mtls_client_cert_path: process.env.MTLS_CLIENT_CERT_PATH || "./certs/node-client.pem",
  mtls_client_key_path: process.env.MTLS_CLIENT_KEY_PATH || "./certs/node-client-key.pem",
  // Email OTP delivery. 'console' logs the code (dev); 'smtp' requires credentials.
  email_delivery_mode: process.env.EMAIL_DELIVERY_MODE || "console",
  smtp_host: process.env.SMTP_HOST,
  smtp_port: parseInt(process.env.SMTP_PORT || "587", 10),
  smtp_user: process.env.SMTP_USER,
  smtp_pass: process.env.SMTP_PASS,
  email_from: process.env.EMAIL_FROM || process.env.SMTP_USER || "aurex@localhost",
  // OTP policy
  otp_ttl_minutes: parseInt(process.env.OTP_TTL_MINUTES || "10", 10),
  otp_max_attempts: parseInt(process.env.OTP_MAX_ATTEMPTS || "5", 10),
  otp_resend_cooldown_seconds: parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS || "60", 10),
  // LIFETIME-per-lineage guess budget for the step-up login OTP. Unlike
  // otp_max_attempts (per-code, resets on resend), this is the TOTAL number of
  // wrong codes a single login lineage (one step_up_id, which resends slide
  // `created_at` on but never RESET `attempts` on) may see before it is
  // exhausted AND consumed. Default 20; the `login_otps.max_attempts` column is
  // repurposed to carry this lifetime budget (no new migration).
  step_up_lifetime_max_attempts: parseInt(process.env.STEP_UP_LIFETIME_MAX_ATTEMPTS || "20", 10),
  // Registration session TTL (Phase B 7-step flow). Sliding window refreshed on
  // each successful step; a session left idle past this expires and must restart.
  registration_session_ttl_minutes: parseInt(process.env.REGISTRATION_SESSION_TTL_MINUTES || "45", 10),
  // registerLimiter ceiling on session creation (step 1). Default 3/hour per IP;
  // overridable via env for tests/ops.
  register_rate_limit_max: parseInt(process.env.REGISTER_RATE_LIMIT_MAX || "3", 10),
  // SMS OTP delivery for the phone step. 'console' logs the code (dev);
  // 'twilio' requires credentials.
  sms_delivery_mode: process.env.SMS_DELIVERY_MODE || "console",
  twilio_account_sid: process.env.TWILIO_ACCOUNT_SID,
  twilio_auth_token: process.env.TWILIO_AUTH_TOKEN,
  twilio_from_number: process.env.TWILIO_FROM_NUMBER,

  // ── Device / location memory (Phase: login device memory + step-up) ─────────
  // When "1" we trust the first entry of the X-Forwarded-For header as the
  // client IP (safe only behind a reverse proxy that overwrites the header).
  // When unset/anything-else we use req.socket.remoteAddress and NEVER honour
  // client-supplied XFF. This mirrors the "never trust XFF without the flag"
  // rule.
  trust_proxy: process.env.TRUST_PROXY === "1",
  // Path to the self-hosted MaxMind GeoLite2-City.mmdb (required for geo), and
  // optionally the GeoLite2-ASN.mmdb. Both loaded lazily; if either is missing
  // the geo layer degrades to "location unknown" instead of failing logins.
  geoip_mmdb_path: process.env.GEOIP_MMDB_PATH,
  geoip_asn_mmdb_path: process.env.GEOIP_ASN_MMDB_PATH,
  // Total override for the whole device-memory layer. Set "0" to fall back to a
  // flat login with no new-device step-up / trusted-device tracking.
  login_device_memory_enabled: process.env.LOGIN_DEVICE_MEMORY_ENABLED !== "0",
  // TTL for the step-up login OTP. Defaults to the shared OTP TTL (10m).
  step_up_ttl_minutes: parseInt(
    process.env.LOGIN_STEP_UP_TTL_MINUTES || process.env.OTP_TTL_MINUTES || "10",
    10
  ),
  // Impossible-travel thresholds. Only triggered when BOTH are exceeded:
  // faster than the fastest commercial jet (~1000 km/h; 1100 default) AND
  // farther than the GPS/roaming false-positive floor (250 km default).
  impossible_travel_speed_kmh: parseInt(process.env.IMPOSSIBLE_TRAVEL_SPEED_KMH || "1100", 10),
  impossible_travel_distance_km: parseInt(process.env.IMPOSSIBLE_TRAVEL_DISTANCE_KM || "250", 10),
  // TTL for the "trust this device" login-alert tokens (single-use).
  alert_ttl_minutes: parseInt(process.env.ALERT_TOKEN_TTL_MINUTES || "30", 10),
  // TTL for self-service password recovery tokens (single-use, emailed).
  // Default 45 min — long enough for an inbox check, short enough that a leaked
  // link has a bounded lifetime.
  recovery_ttl_minutes: parseInt(process.env.RECOVERY_TOKEN_TTL_MINUTES || "45", 10),
  // Public base URL used to build the device-trust link inside alert emails.
  backend_public_base_url: process.env.BACKEND_PUBLIC_BASE_URL || "http://localhost:9000",

  // ── Phase D: VPN / risk score / CAPTCHA / per-device registration cap ───────
  // X4BNet datacenter + optional VPN-only CIDR lists (npm run vpn:init).
  // When unset, VPN signal degrades to "absent" (never blocks as false-positive).
  vpn_datacenter_list_path: process.env.VPN_DATACENTER_LIST_PATH,
  vpn_only_list_path: process.env.VPN_ONLY_LIST_PATH,
  // ProxyCheck.io API key — primary API fallback for the vpn-detection
  // hybrid chain (free tier: 1,000 queries/day). Absent → provider skipped.
  proxycheck_api_key: process.env.PROXYCHECK_API_KEY,
  // Abstract API (IP Intelligence) key — secondary API fallback, only called
  // when ProxyCheck is unavailable/exhausted. Absent → provider skipped.
  abstract_ip_api_key: process.env.ABSTRACT_IP_API_KEY,
  // Abstract API (Phone Intelligence) key — primary API fallback for the
  // phone-intelligence category (free tier: 1 request/sec). Absent → skipped.
  abstract_phone_api_key: process.env.ABSTRACT_PHONE_API_KEY,
  // omkarcloud carrier-lookup API key — secondary phone-intelligence
  // fallback; the only provider exposing the voip/disposable signal.
  // Absent → skipped.
  omkarcloud_api_key: process.env.OMKARCLOUD_API_KEY,
  // Abstract API (Email Reputation) key — fallback for inconclusive local
  // email checks (free tier: 1 request/sec). Absent → skipped.
  abstract_email_api_key: process.env.ABSTRACT_EMAIL_API_KEY,
  // Deep Email Validator SMTP probe — OFF by default (connects to the
  // target mail server: slow, greylisting-prone). Opt in explicitly.
  email_reputation_enable_smtp: process.env.EMAIL_REPUTATION_ENABLE_SMTP === "true",
  // Optional ASN numbers flagged as VPN/proxy (requires GeoIP-ASN mmdb).
  vpn_known_asns: new Set(
    (process.env.VPN_KNOWN_ASNS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  ),
  // Cloudflare Turnstile server secret. No key → CAPTCHA feature off.
  turnstile_secret_key: process.env.TURNSTILE_SECRET_KEY,
  captcha_enabled:
    Boolean(process.env.TURNSTILE_SECRET_KEY) &&
    process.env.CAPTCHA_ENABLED !== "0",
  // Default fail-closed on Turnstile network/service errors.
  captcha_fail_open: process.env.CAPTCHA_FAIL_OPEN === "1",
  // Max finalized accounts per device fingerprint (all-time). Default 3.
  device_registration_cap: positiveIntEnv("DEVICE_REGISTRATION_CAP", 3),

  // ── Local-AI model catalog & download proxy (modules/models) ───────────────
  // HuggingFace token used ONLY server-side to fetch gated models
  // (litert-community Gemma family). Never sent to clients. Optional until a
  // gated model is requested; the proxy fails with a clear 502 when missing.
  hf_token: process.env.HF_TOKEN,
  // Disk cache root for downloaded model files. Created on demand.
  model_cache_dir: process.env.MODEL_CACHE_DIR || "./data/model-cache",
  // Catalog source-of-truth file (relative to backend root).
  model_catalog_file: process.env.MODEL_CATALOG_FILE || "./data/models/models_unified.json",
  // Per-user daily cap on completed model downloads (prompt 02 limiter).
  model_download_max_per_day: positiveIntEnv("MODEL_DOWNLOAD_MAX_PER_DAY", 5),
};

export const config = Object.freeze(_config);