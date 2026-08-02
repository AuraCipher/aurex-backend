// Global test setup -- sets env vars at TOP LEVEL so they are available
// when source modules are imported (vitest runs setupFiles before test files).
process.env.NODE_ENV = "test";
process.env.PORT = "9000";
process.env.JWT_SECRET = "test-jwt-secret-for-testing-only";
process.env.VAULT_ENCRYPTION_KEY = "ab1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcd";
process.env.INTERNAL_API_KEY = "dev-internal-key";
process.env.AI_SERVICE_URL = "http://localhost:18000";
process.env.DATABASE_URL = "postgresql://test:test@localhost:15432/aurex_test";
process.env.AUDIT_LOG_DIR = "./logs/test-audit";
process.env.CERT_DIR = "./certs";
process.env.SERVICE_AUTH_PRIVATE_KEY_PATH = "./certs/service-auth-private.pem";
process.env.SERVICE_AUTH_PUBLIC_KEY_PATH = "./certs/service-auth-public.pem";
process.env.NONCE_CLEANUP_INTERVAL_MS = "300000";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.COOKIE_SECRET = "test-cookie-secret";
process.env.MTLS_INTERNAL_PORT = "9443";
process.env.MTLS_CA_PATH = "./certs/ca.pem";
process.env.MTLS_SERVER_CERT_PATH = "./certs/node-server.pem";
process.env.MTLS_SERVER_KEY_PATH = "./certs/node-server-key.pem";
process.env.MTLS_CLIENT_CERT_PATH = "./certs/node-client.pem";
process.env.MTLS_CLIENT_KEY_PATH = "./certs/node-client-key.pem";
// Email OTP delivery for tests: console mode (no SMTP transport).
process.env.EMAIL_DELIVERY_MODE = "console";
process.env.OTP_TTL_MINUTES = "10";
process.env.OTP_MAX_ATTEMPTS = "5";
process.env.OTP_RESEND_COOLDOWN_SECONDS = "60";
