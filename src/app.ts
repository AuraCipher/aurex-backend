import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import { config } from "./shared/config/config";
import { storageConfig } from "./config/storage";
import routes from "./routes";
import globalErrorHandler from "./middlewares/globalErrorHandler";

const app = express();
app.use(express.json({ limit: '500kb' }));

// ── Static file serving for local storage (dev only) ──────────────────────
if (storageConfig.provider === 'local') {
  const localPath = path.resolve(storageConfig.local.path);
  app.use('/files', express.static(localPath, {
    index: false,
    immutable: true,
    maxAge: '1h',
  }));
}

// ── DEVELOPMENT LOGGING (strict allowlist: development only) ──────────────
const isDevEnv = process.env.NODE_ENV === "development";
// Verbose body/header dump is OPT-IN. Read directly from process.env (no
// config.ts change). Compact morgan line always runs in dev regardless.
const devLogBodies = process.env.DEV_LOG_BODIES === "1";

// Header keys that carry credentials. Lower-cased to match Node's `req.headers`
// key casing (Node lower-cases all incoming header names). set-cookie included
// for proxies; cookie for any incidental browser-attached cookie string.
const SENSITIVE_HEADERS = new Set([
  "authorization", "cookie", "set-cookie", "proxy-authorization",
  "x-api-key", "x-internal-api-key", "x-service-token", "x-end-user-token",
]);

// Request/response body matchers. Keys are normalized (strip non-alphanumerics,
// lowercase) so password/current_password/currentPassword/confirm_password_hash
// all match. `code` is redacted in REQUEST bodies (it is ALWAYS the step-up /
// registration OTP) but NOT in RESPONSE bodies (there it is a status/error code
// like email_taken / account_locked).
const REQUEST_BODY_TOKENS  = ["password", "passphrase", "secret", "token", "hash", "otp", "code"];
const RESPONSE_BODY_TOKENS = ["password", "passphrase", "secret", "token", "hash", "otp"];

const keyIsSensitive = (key: string, tokens: string[]): boolean => {
  const norm = key.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  return tokens.some((t) => norm === t || norm.includes(t));
};

const redactBody = (body: unknown, tokens: string[]): unknown => {
  if (body === null || body === undefined) return body;
  if (Array.isArray(body)) return body.map((v) => redactBody(v, tokens));
  if (typeof body !== "object") return body;
  const sanitized: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    const val = (body as Record<string, unknown>)[key];
    if (keyIsSensitive(key, tokens)) {
      sanitized[key] = "[REDACTED]";
      continue;
    }
    if (typeof val === "object" && val !== null) {
      // Recurse so a credential nested inside a row/array (e.g. a vault entry's
      // `password`) is masked too — not just top-level keys.
      sanitized[key] = redactBody(val, tokens);
    } else if (typeof val === "string" && val.length > 500) {
      sanitized[key] = `[TRUNCATED STRING length: ${val.length}]`;
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
};

if (isDevEnv) {
  // 1. Compact Morgan log (method, query-stripped url, status, response time,
  // bytes). The query string is always stripped so a one-shot alert token in a
  // URL ("wasn't me" link) can never persist to dev logs.
  app.use(morgan((tokens, req, res) => {
    const url = String(req.originalUrl || req.url || "").split("?")[0];
    const method = tokens.method?.(req, res) || "-";
    const status = tokens.status?.(req, res) || "-";
    const responseTime = tokens["response-time"]?.(req, res) || "-";
    const contentLength = tokens.res?.(req, res, "content-length") || 0;
    return `${method} ${url} ${status} ${responseTime} ms - ${contentLength}`;
  }));

  // 2. OPT-IN verbose middleware to log Request Body/Query/Params + Response
  // Body. Only enabled when DEV_LOG_BODIES=1.
  if (devLogBodies) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      // ---- LOG REQUEST ----
      console.log(`\n================= INCOMING REQUEST =================`);
      // Query string is stripped here too (same reason as the morgan line): a
      // one-shot token in a URL must never persist to dev logs.
      console.log(`[${new Date().toISOString()}] ${req.method} ${(req.originalUrl ?? "").split("?")[0]}`);

      const sanitizedHeaders: Record<string, unknown> = { ...req.headers };
      for (const key of Object.keys(sanitizedHeaders)) {
        if (SENSITIVE_HEADERS.has(key.toLowerCase())) sanitizedHeaders[key] = "[REDACTED]";
      }
      console.log(`Headers:`, JSON.stringify(sanitizedHeaders, null, 2));

      if (Object.keys(req.query).length > 0) {
        // Redact the single-use alert token if it ever appears in a query string
        // (the "wasn't me" link) so it is not persisted to dev logs.
        const sanitizedQuery = { ...req.query };
        if (sanitizedQuery.token) sanitizedQuery.token = "[REDACTED]";
        console.log(`Query:`, JSON.stringify(sanitizedQuery, null, 2));
      }

      if (Object.keys(req.params).length > 0) {
        console.log(`Params:`, JSON.stringify(req.params, null, 2));
      }

      if (req.body && Object.keys(req.body).length > 0) {
        // Request body tokens include `code` (always the step-up / registration OTP).
        console.log(`Body:`, JSON.stringify(redactBody(req.body, REQUEST_BODY_TOKENS), null, 2));
      }

      // ---- LOG RESPONSE ----
      // We override res.send and res.json to capture the outgoing body. Both
      // apply the RESPONSE token list, which intentionally EXCLUDES `code` so
      // error/status codes (email_taken, account_locked) stay visible.
      const originalSend = res.send;
      const originalJson = res.json;

      res.send = function (body) {
        console.log(`\n----------------- OUTGOING RESPONSE ----------------`);
        console.log(`Status: ${res.statusCode}`);
        let out: unknown = body;
        const raw = body;
        if (typeof raw === "string") {
          try { out = redactBody(JSON.parse(raw), RESPONSE_BODY_TOKENS); }
          catch { /* not JSON — res.send is only hit by server internals, never secrets; log verbatim */ }
        } else {
          out = redactBody(raw, RESPONSE_BODY_TOKENS);
        }
        console.log(`Body (res.send):`, typeof out === "string" ? out : JSON.stringify(out, null, 2));
        console.log(`====================================================\n`);
        return originalSend.call(this, body);
      };

      res.json = function (body) {
        console.log(`\n----------------- OUTGOING RESPONSE ----------------`);
        console.log(`Status: ${res.statusCode}`);
        const sanitized = redactBody(body, RESPONSE_BODY_TOKENS) as Record<string, unknown>;
        if (sanitized?.embedding_bytes) sanitized.embedding_bytes = "[TRUNCATED BASE64]";
        console.log(`Body (res.json):`, JSON.stringify(sanitized, null, 2));
        console.log(`====================================================\n`);
        return originalJson.call(this, body);
      };

      next();
    });
  }
}
// ─────────────────────────────────────────────────────────────

app.use(helmet());

app.use(cors({
    origin: config.cors_origin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(routes)
app.use(globalErrorHandler);


export default app;