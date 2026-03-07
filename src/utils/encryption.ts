import crypto from "crypto";
import { config } from "../config/config";

// AES-256-GCM requires a 32-byte key.
// We store it as a 64-char hex string in the env and convert once at startup.
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16; // 128-bit IV recommended for GCM
const KEY = Buffer.from(config.vault_encryption_key, "hex");

// ── Encrypt ─────────────────────────────────────────────────
// Returns a colon-separated string: iv:authTag:ciphertext (all hex)
// A fresh random IV is generated for EVERY call — never reused.

const encrypt = (plaintext: string): string => {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");

  // GCM produces a 16-byte authentication tag that proves the
  // ciphertext hasn't been tampered with
  const authTag = cipher.getAuthTag().toString("hex");

  // Store format: iv:authTag:encryptedText
  return `${iv.toString("hex")}:${authTag}:${encrypted}`;
};

// ── Decrypt ─────────────────────────────────────────────────
// Expects the iv:authTag:ciphertext format produced by encrypt().
// If the authTag doesn't match (data was tampered with), GCM will
// throw automatically — we let that error propagate.

const decrypt = (encryptedPayload: string): string => {
  const parts = encryptedPayload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format");
  }

  const [ivHex, authTagHex, ciphertext] = parts as [string, string, string];

  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);

  // setAuthTag MUST be called before update/final so GCM can verify integrity
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
};

export { encrypt, decrypt };
