import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { config } from "../config/config";

export interface MtlsServerCerts {
  key: Buffer;
  cert: Buffer;
  ca: Buffer;
}

/**
 * Fail-loud loader for the backend's mTLS server certificate bundle.
 *
 * Reads the Node server key/cert plus the CA chain from the explicit
 * config.mtls_* path fields and throws (rather than silently degrading)
 * when any file is missing. The internal HTTPS listener must never start
 * without mutual TLS — that is the entire point of reinstating mTLS.
 *
 * Returns buffers ready to pass to `https.createServer()`:
 *   { key, cert, ca, requestCert: true, rejectUnauthorized: true }
 */
export function loadMtlsServerCerts(): MtlsServerCerts {
  const keyPath = resolve(config.mtls_server_key_path);
  const certPath = resolve(config.mtls_server_cert_path);
  const caPath = resolve(config.mtls_ca_path);

  const missing = [keyPath, certPath, caPath].filter((p) => !existsSync(p));
  if (missing.length > 0) {
    throw new Error(
      `mTLS server certificates missing: ${missing.join(", ")}. ` +
        "Run backend/scripts/generate-certs.sh to generate them."
    );
  }

  return {
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
    ca: readFileSync(caPath),
  };
}

export interface MtlsClientCerts { key: Buffer; cert: Buffer; ca: Buffer; }

/** Load the Node->Python mTLS client cert chain. Throws loudly if any file is
 *  missing so we never silently fall back to plain HTTP toward the AI service. */
export function loadMtlsClientCert(): MtlsClientCerts {
  const keyPath = resolve(config.mtls_client_key_path);
  const certPath = resolve(config.mtls_client_cert_path);
  const caPath = resolve(config.mtls_ca_path);
  const missing = [keyPath, certPath, caPath].filter((p) => !existsSync(p));
  if (missing.length > 0) {
    throw new Error(
      `mTLS client certificates missing: ${missing.join(", ")}. Run backend/scripts/generate-certs.sh to generate them.`
    );
  }
  return { key: readFileSync(keyPath), cert: readFileSync(certPath), ca: readFileSync(caPath) };
}
