import jwt from "jsonwebtoken";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { config } from "../../../shared/config/config";
import { pool } from "../../../shared/db/pool";
import { constantTimeCompare } from "../../../shared/crypto/constantTimeCompare";
import { CapabilityTokenPayload } from "./serviceAuthTypes";
import { writeAuditEntry } from "./auditService";

// ── RSA key loading for RS256 ──────────────────────────────────────
let _rsaPrivateKey: string | null = null;
let _rsaPublicKey: string | null = null;

try {
  const privPath = path.resolve(config.service_auth_private_key_path);
  if (fs.existsSync(privPath)) {
    _rsaPrivateKey = fs.readFileSync(privPath, "utf8");
    console.log("serviceAuth: loaded RSA private key for RS256 signing");
  } else {
    console.warn("serviceAuth: no RSA private key found, will use HS256");
  }
  const pubPath = path.resolve(config.service_auth_public_key_path);
  if (fs.existsSync(pubPath)) {
    _rsaPublicKey = fs.readFileSync(pubPath, "utf8");
    console.log("serviceAuth: loaded RSA public key for RS256 verification");
  }
} catch (err) {
  console.warn("serviceAuth: failed to load RSA keys, will use HS256:", (err as Error).message);
}

/**
 * Issue a signed capability token for service-to-service auth.
 * Creates a JWT (HS256) with scope, user ID, nonce, and trace ID,
 * then inserts the nonce into the database for replay protection.
 */
export function issueCapabilityToken(
  uid: number,
  scope: string,
  tid: string,
  rid?: string
): { token: string; jti: string } {
  const jti = crypto.randomUUID();
  const exp = Math.floor(Date.now() / 1000) + config.service_auth_token_expiry_sec;

  const payload: Record<string, unknown> = {
    iss: "aurex-backend",
    sub: scope,
    uid,
    exp,
    jti,
    tid,
  };
  if (rid) payload.rid = rid;

  const token = _rsaPrivateKey
    ? jwt.sign(payload, _rsaPrivateKey, { algorithm: "RS256" })
    : jwt.sign(payload, config.service_auth_secret, { algorithm: "HS256" });

  // Insert nonce asynchronously — fire and forget for token issuance
  const expiresAt = new Date((exp - 10) * 1000);
  pool.query(
    `INSERT INTO service_auth_nonces (jti, expires_at) VALUES ($1, $2) ON CONFLICT (jti) DO NOTHING`,
    [jti, expiresAt]
  ).catch((err: Error) => {
    console.error("Nonce insert failed:", err);
  });

  // Audit: log token issuance
  writeAuditEntry({
    trace_id: tid,
    direction: "node_to_python",
    operation: "issue_capability_token",
    scope,
    user_id: uid,
    token_jti: jti,
    token_exp: exp,
    verification_result: "issued",
  });

  return { token, jti };
}

/**
 * Verify a capability token issued by the backend.
 * Checks: signature validity, issuer claim, scope match, expiry,
 * and atomic nonce consumption (replay defense).
 */
export async function verifyCapabilityToken(
  token: string,
  expectedScope: string
): Promise<{ valid: boolean; payload?: CapabilityTokenPayload; reason?: string }> {
  try {
    let decoded: CapabilityTokenPayload;
    try {
      // Try RS256 first if we have the public key loaded
      if (_rsaPublicKey) {
        decoded = jwt.verify(token, _rsaPublicKey, { algorithms: ["RS256"] }) as CapabilityTokenPayload;
      } else {
        decoded = jwt.verify(token, config.service_auth_secret, { algorithms: ["HS256"] }) as CapabilityTokenPayload;
      }
    } catch (rsErr) {
      // Fallback to HS256 for tokens signed before the migration
      decoded = jwt.verify(token, config.service_auth_secret, { algorithms: ["HS256"] }) as CapabilityTokenPayload;
    }

    // 1. Check issuer
    if (decoded.iss !== "aurex-backend") {
      writeAuditEntry({
        trace_id: decoded.tid,
        direction: "python_to_node",
        operation: "verify_capability_token",
        scope: expectedScope,
        user_id: decoded.uid,
        token_jti: decoded.jti,
        token_exp: decoded.exp,
        verification_result: "rejected",
        error: "invalid issuer",
      });
      return { valid: false, reason: "invalid issuer" };
    }

    // 2. Scope match — supports wildcard prefix matching (e.g., "notes:*" matches "notes:list")
    if (!scopeMatches(decoded.sub, expectedScope)) {
      writeAuditEntry({
        trace_id: decoded.tid,
        direction: "python_to_node",
        operation: "verify_capability_token",
        scope: expectedScope,
        user_id: decoded.uid,
        token_jti: decoded.jti,
        token_exp: decoded.exp,
        verification_result: "rejected",
        error: "scope mismatch",
      });
      return { valid: false, reason: "scope mismatch" };
    }

    // 3. Timestamp check (allow 10s clock skew)
    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp < now - 10) {
      writeAuditEntry({
        trace_id: decoded.tid,
        direction: "python_to_node",
        operation: "verify_capability_token",
        scope: expectedScope,
        user_id: decoded.uid,
        token_jti: decoded.jti,
        token_exp: decoded.exp,
        verification_result: "rejected",
        error: "token expired",
      });
      return { valid: false, reason: "token expired" };
    }

    // 4. Nonce — atomic check-and-consume
    const consumed = await consumeNonce(decoded.jti);
    if (!consumed) {
      writeAuditEntry({
        trace_id: decoded.tid,
        direction: "python_to_node",
        operation: "verify_capability_token",
        scope: expectedScope,
        user_id: decoded.uid,
        token_jti: decoded.jti,
        token_exp: decoded.exp,
        verification_result: "rejected",
        error: "replay detected",
      });
      return { valid: false, reason: "replay detected" };
    }

    // Audit: log successful verification
    writeAuditEntry({
      trace_id: decoded.tid,
      direction: "python_to_node",
      operation: "verify_capability_token",
      scope: expectedScope,
      user_id: decoded.uid,
      token_jti: decoded.jti,
      token_exp: decoded.exp,
      verification_result: "success",
    });

    return { valid: true, payload: decoded };
  } catch (err) {
    // Distinguish expiry from signature errors — both throw in the
    // RS256→HS256 fallback chain, but the cause is different and the
    // wrong label wastes debugging time ("did the cert change?" vs "just expired").
    // Use error-name check rather than instanceof so it works even when
    // jsonwebtoken is mocked in tests (TokenExpiredError may be undefined).
    const isExpired = err && typeof err === "object" && (err as Error).name === "TokenExpiredError";
    writeAuditEntry({
      trace_id: "unknown",
      direction: "python_to_node",
      operation: "verify_capability_token",
      scope: expectedScope,
      user_id: null,
      token_jti: null,
      token_exp: null,
      verification_result: "rejected",
      error: isExpired ? "token expired" : "invalid signature",
    });
    return { valid: false, reason: isExpired ? "token expired" : "invalid signature" };
  }
}

/**
 * Constant-time string comparison wrapper.
 */
export function safeCompare(a: string, b: string): boolean {
  return constantTimeCompare(a, b);
}

/**
 * Scope match with wildcard prefix support.
 * - "notes:list" matches "notes:list" (exact)
 * - "notes:list" matches "notes:*" (wildcard — prefix matches)
 * - "vault:list" does NOT match "notes:*"
 * Scope strings are operation names (not secrets), so length-variable prefix
 * matching is acceptable here — the security boundary is in the token signature
 * and nonce, not in scope string obscurity.
 */
function scopeMatches(tokenScope: string, expectedScope: string): boolean {
  // Wildcard match: if expectedScope ends with ":*", check the prefix
  if (expectedScope.endsWith(":*")) {
    const prefix = expectedScope.slice(0, -2);
    if (tokenScope.startsWith(prefix)) {
      return true;
    }
  }
  // Exact constant-time match
  return constantTimeCompare(tokenScope, expectedScope);
}

/**
 * Atomically consume a nonce — update consumed flag and return whether
 * the nonce was actually available (was not already consumed).
 */
async function consumeNonce(jti: string): Promise<boolean> {
  const result = await pool.query(
    `UPDATE service_auth_nonces SET consumed = TRUE, consumed_at = NOW()
     WHERE jti = $1 AND consumed = FALSE
     RETURNING 1`,
    [jti]
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Start periodic cleanup of expired nonces.
 * Runs every `intervalMs` milliseconds. Default: every 5 minutes.
 */
export function startNonceCleanup(intervalMs?: number): NodeJS.Timeout {
  const ms = intervalMs ?? config.nonce_cleanup_interval;
  return setInterval(async () => {
    try {
      const result = await pool.query(
        `DELETE FROM service_auth_nonces WHERE expires_at < NOW() - INTERVAL '10 minutes'`
      );
      if ((result.rowCount ?? 0) > 0) {
        console.log(`Cleaned up ${result.rowCount} expired nonces`);
      }
    } catch (err) {
      console.error("Nonce cleanup error:", err);
    }
  }, ms);
}
