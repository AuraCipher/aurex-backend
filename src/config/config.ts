import { config as conf } from "dotenv";

conf();

const getRequiredEnv = (key: string): string => {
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
};

export const config = Object.freeze(_config);