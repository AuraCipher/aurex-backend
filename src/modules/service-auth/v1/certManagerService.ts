import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { config } from "../../../shared/config/config";

interface Certs {
  caCert: Buffer;
  nodeCert: Buffer;
  nodeKey: Buffer;
  pythonCert: Buffer;
}

let loadedCerts: Certs | null = null;

/**
 * Load mTLS certificate files from the configured cert directory.
 * In development mode, prints a log message since mTLS is not enforced.
 */
export function loadCerts(): Certs | null {
  if (loadedCerts) return loadedCerts;

  const certDir = resolve(config.cert_dir);

  if (config.nodeEnv === "development") {
    console.log("[certManagerService] Dev mode: mTLS certs loaded in memory (not enforced)");
  }

  try {
    loadedCerts = {
      caCert: readFileSync(`${certDir}/ca.pem`),
      nodeCert: readFileSync(`${certDir}/node-server.pem`),
      nodeKey: readFileSync(`${certDir}/node-server-key.pem`),
      pythonCert: readFileSync(`${certDir}/python-server.pem`),
    };
    return loadedCerts;
  } catch (err) {
    console.warn("[certManagerService] Certificate files not found. mTLS unavailable.");
    return null;
  }
}

let rotationTimer: NodeJS.Timeout | null = null;

/**
 * Start periodic cert rotation. In production, this reloads certs
 * from disk at the given interval. In development, it's a no-op.
 */
export function startCertRotation(intervalMs = 3600000): void {
  if (rotationTimer) {
    clearInterval(rotationTimer);
  }
  rotationTimer = setInterval(() => {
    loadedCerts = null;
    loadCerts();
  }, intervalMs);

  if (config.nodeEnv === "development") {
    console.log(`[certManagerService] Dev mode: cert rotation started (interval: ${intervalMs}ms, stub: no actual rotation)`);
  }
}

/**
 * Stop periodic cert rotation.
 */
export function stopCertRotation(): void {
  if (rotationTimer) {
    clearInterval(rotationTimer);
    rotationTimer = null;
  }
}
