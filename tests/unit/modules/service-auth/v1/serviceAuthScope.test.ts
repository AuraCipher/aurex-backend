import { describe, it, expect } from "vitest";
import { isAllowedScope, DEFAULT_SCOPE_ALLOWLIST } from "../../../../../src/modules/service-auth/v1/serviceAuthScope";

describe("modules/service-auth/v1/serviceAuthScope", () => {
  it("falls back to the hardcoded allowlist when the env allowlist is empty", async () => {
    const mod = await import("../../../../../src/modules/service-auth/v1/serviceAuthScope");
    expect(DEFAULT_SCOPE_ALLOWLIST.length).toBeGreaterThan(0);
    expect(mod.isAllowedScope("notes:list", [])).toBe(true);
    expect(mod.isAllowedScope("vault:create", [])).toBe(true);
    expect(mod.isAllowedScope("vault-password:read", [])).toBe(true);
    expect(mod.isAllowedScope("app-control:execute", [])).toBe(true);
  });

  it("rejects unknown/arbitrary scopes from the hardcoded allowlist", () => {
    expect(isAllowedScope("sys:admin", [])).toBe(false);
    expect(isAllowedScope("anything:write", [])).toBe(false);
  });

  it("matches sub-operations under an allowed wildcard prefix", () => {
    expect(isAllowedScope("vault:folders:list", ["vault:*", "notes:*"])).toBe(true);
    expect(isAllowedScope("notes:categories-delete", ["notes:*"])).toBe(true);
  });

  it("uses the env allowlist verbatim when provided (overrides default)", () => {
    expect(isAllowedScope("vault:list", ["vault:*"])).toBe(true);
    // notes:* not in the env allowlist — rejected despite being in the default.
    expect(isAllowedScope("notes:list", ["vault:*"])).toBe(false);
  });

  it("honours exact-match allowlist entries", () => {
    expect(isAllowedScope("notes:list", ["notes:list"])).toBe(true);
    expect(isAllowedScope("notes:create", ["notes:list"])).toBe(false);
  });
});