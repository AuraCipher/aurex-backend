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
};

export const config = Object.freeze(_config);