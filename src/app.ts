import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { config } from "./shared/config/config";
import routes from "./routes";
import globalErrorHandler from "./middlewares/globalErrorHandler";

const app = express();
app.use(express.json());

// ── DEVELOPMENT LOGGING ──────────────────────────────────────
if (config.nodeEnv !== "production") {
  // 1. Detailed Morgan log (includes response time, status, bytes)
  app.use(morgan("dev"));

  // 2. Custom middleware to log Request Body/Query/Params + Response Body
  app.use((req: Request, res: Response, next: NextFunction) => {
    // ---- LOG REQUEST ----
    console.log(`\n================= INCOMING REQUEST =================`);
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    console.log(`Headers:`, JSON.stringify(req.headers, null, 2));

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
      const sanitized = { ...req.body };
      // Redact sensitive keys
      const sensitiveKeys = ["password", "confirmPassword", "token", "passphrase"];
      for (const key of sensitiveKeys) {
        if (sanitized[key]) sanitized[key] = "[REDACTED]";
      }
      // Truncate giant base64 strings if any
      for (const key of Object.keys(sanitized)) {
        if (typeof sanitized[key] === "string" && sanitized[key].length > 500) {
          sanitized[key] = `[TRUNCATED STRING length: ${sanitized[key].length}]`;
        }
      }
      console.log(`Body:`, JSON.stringify(sanitized, null, 2));
    }

    // ---- LOG RESPONSE ----
    // We override res.send and res.json to capture the outgoing body
    const originalSend = res.send;
    const originalJson = res.json;

    res.send = function (body) {
      console.log(`\n----------------- OUTGOING RESPONSE ----------------`);
      console.log(`Status: ${res.statusCode}`);
      console.log(`Body (res.send):`, body);
      console.log(`====================================================\n`);
      return originalSend.call(this, body);
    };

    res.json = function (body) {
      console.log(`\n----------------- OUTGOING RESPONSE ----------------`);
      console.log(`Status: ${res.statusCode}`);
      const sanitized = { ...body };
      if (sanitized.token) sanitized.token = "[REDACTED]";
      if (sanitized.embedding_bytes) sanitized.embedding_bytes = "[TRUNCATED BASE64]";
      console.log(`Body (res.json):`, JSON.stringify(sanitized, null, 2));
      console.log(`====================================================\n`);
      return originalJson.call(this, body);
    };

    next();
  });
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