import { describe, it, expect, beforeEach } from "vitest";

describe("shared/encryption/encryption", () => {
  let encrypt: (plaintext: string) => string;
  let decrypt: (payload: string) => string;

  beforeEach(async () => {
    // Reload for clean state
    const mod = await import("../../../../src/shared/encryption/encryption");
    encrypt = mod.encrypt;
    decrypt = mod.decrypt;
  });

  describe("encrypt", () => {
    it("returns colon-separated iv:authTag:ciphertext", () => {
      const result = encrypt("hello world");
      const parts = result.split(":");
      expect(parts.length).toBe(3);
      // Each part should be hex string
      expect(parts[0]).toMatch(/^[0-9a-f]+$/i);
      expect(parts[1]).toMatch(/^[0-9a-f]+$/i);
      expect(parts[2]).toMatch(/^[0-9a-f]+$/i);
    });

    it("same plaintext produces different ciphertext each call", () => {
      const result1 = encrypt("hello world");
      const result2 = encrypt("hello world");
      expect(result1).not.toBe(result2);
    });

    it("different plaintexts produce different outputs", () => {
      const result1 = encrypt("hello world");
      const result2 = encrypt("different message");
      expect(result1).not.toBe(result2);
    });
  });

  describe("decrypt", () => {
    it("reverses encrypt (round-trip)", () => {
      const plaintext = "hello world";
      const encrypted = encrypt(plaintext);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it("throws on invalid payload format", () => {
      expect(() => decrypt("invalid-format")).toThrow(
        "Invalid encrypted payload format"
      );
      expect(() => decrypt("too:many:parts:here")).toThrow(
        "Invalid encrypted payload format"
      );
    });

    it("throws on tampered ciphertext", () => {
      const encrypted = encrypt("secret data");
      const parts = encrypted.split(":");
      // Tamper with the ciphertext portion
      const tampered = `${parts[0]}:${parts[1]}:deadbeefcafebabe`;
      expect(() => decrypt(tampered)).toThrow();
    });
  });

  describe("edge cases", () => {
    it("round-trips unicode and special characters", () => {
      const input = "Hello 世界 🌍 \n\t特殊字符!@#$%^&*()";
      const encrypted = encrypt(input);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(input);
    });

    it("round-trips empty string", () => {
      const encrypted = encrypt("");
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe("");
    });
  });
});
