import { config as conf } from "dotenv";

conf();

export const getRequiredEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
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
  internal_api_key: process.env.INTERNAL_API_KEY || "dev-internal-key",
  audit_log_dir: process.env.AUDIT_LOG_DIR || "./logs/audit",
  cert_dir: process.env.CERT_DIR || "./certs",
  nonce_cleanup_interval: parseInt(process.env.NONCE_CLEANUP_INTERVAL_MS || "300000", 10),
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
};

export const config = Object.freeze(_config);