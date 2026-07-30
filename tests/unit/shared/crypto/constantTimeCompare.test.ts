import { describe, it, expect } from "vitest";
import { constantTimeCompare } from "../../../../src/shared/crypto/constantTimeCompare";

describe("shared/crypto/constantTimeCompare", () => {
  it("returns true for identical strings", () => {
    expect(constantTimeCompare("abc", "abc")).toBe(true);
  });

  it("returns false for different strings of same length", () => {
    expect(constantTimeCompare("abc", "xyz")).toBe(false);
  });

  it("returns false for different strings of different lengths", () => {
    expect(constantTimeCompare("abc", "abcdef")).toBe(false);
  });

  it("returns true for two empty strings", () => {
    expect(constantTimeCompare("", "")).toBe(true);
  });

  it("returns false when one string is empty and the other is not", () => {
    expect(constantTimeCompare("", "a")).toBe(false);
    expect(constantTimeCompare("a", "")).toBe(false);
  });

  it("distinguishes similar strings differing by one character", () => {
    expect(constantTimeCompare("password", "passw0rd")).toBe(false);
  });

  it("handles strings with unicode characters", () => {
    expect(constantTimeCompare("café", "café")).toBe(true);
    expect(constantTimeCompare("café", "cafe")).toBe(false);
  });
});
