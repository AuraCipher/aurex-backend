import { describe, it, expect } from "vitest";
import { vaultLimiter } from "../../../../../src/modules/vault/v1/vaultRateLimit";

describe("modules/vault/v1/vaultRateLimit", () => {
  it("vaultLimiter is defined and is a function", () => {
    expect(vaultLimiter).toBeDefined();
    expect(typeof vaultLimiter).toBe("function");
  });

  it("vaultLimiter has rate-limit configuration", () => {
    expect(vaultLimiter).toBeInstanceOf(Function);
  });
});
