import { describe, it, expect } from "vitest";
import { loginLimiter, accountLoginLimiter, registerLimiter } from "../../../../../src/modules/auth/v1/authRateLimit";

describe("modules/auth/v1/authRateLimit", () => {
  describe("loginLimiter", () => {
    it("is defined and is a function", () => {
      expect(loginLimiter).toBeDefined();
      expect(typeof loginLimiter).toBe("function");
    });
  });

  describe("accountLoginLimiter", () => {
    it("is defined and is a function", () => {
      expect(accountLoginLimiter).toBeDefined();
      expect(typeof accountLoginLimiter).toBe("function");
    });
  });

  describe("registerLimiter", () => {
    it("is defined and is a function", () => {
      expect(registerLimiter).toBeDefined();
      expect(typeof registerLimiter).toBe("function");
    });
  });
});
