import { describe, it, expect, beforeEach } from "vitest";
import { validationResult } from "express-validator";
import { createMockReq } from "../../../../fixtures/mock-express";

describe("modules/auth/v1/recoveryValidators", () => {
  let mockReq: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: {} });
  });

  const runValidators = async (validators: any[]) => {
    for (const v of validators) {
      await v.run(mockReq);
    }
    return validationResult(mockReq);
  };

  describe("recoverRequestValidator", () => {
    it("accepts a valid identifier", async () => {
      mockReq.body = { identifier: "victim@test.com" };
      const { recoverRequestValidator } = await import(
        "../../../../../src/modules/auth/v1/recoveryValidators"
      );
      const errors = await runValidators(recoverRequestValidator());
      expect(errors.isEmpty()).toBe(true);
    });

    it("rejects a missing/empty identifier", async () => {
      mockReq.body = { identifier: "   " };
      const { recoverRequestValidator } = await import(
        "../../../../../src/modules/auth/v1/recoveryValidators"
      );
      const errors = await runValidators(recoverRequestValidator());
      expect(errors.isEmpty()).toBe(false);
    });
  });

  describe("recoverConsumeValidator", () => {
    it("accepts a token + a >=8-char new password", async () => {
      mockReq.body = { token: "raw-token-abc", newPassword: "NewPass123!" };
      const { recoverConsumeValidator } = await import(
        "../../../../../src/modules/auth/v1/recoveryValidators"
      );
      const errors = await runValidators(recoverConsumeValidator());
      expect(errors.isEmpty()).toBe(true);
    });

    it("rejects a missing token", async () => {
      mockReq.body = { token: "", newPassword: "NewPass123!" };
      const { recoverConsumeValidator } = await import(
        "../../../../../src/modules/auth/v1/recoveryValidators"
      );
      const errors = await runValidators(recoverConsumeValidator());
      expect(errors.isEmpty()).toBe(false);
    });

    it("rejects a password shorter than 8 chars (change-password parity)", async () => {
      mockReq.body = { token: "raw-token-abc", newPassword: "short" };
      const { recoverConsumeValidator } = await import(
        "../../../../../src/modules/auth/v1/recoveryValidators"
      );
      const errors = await runValidators(recoverConsumeValidator());
      expect(errors.isEmpty()).toBe(false);
      const passwordErrors = errors.array().filter((e: any) => e.path === "newPassword");
      expect(passwordErrors.length).toBeGreaterThan(0);
    });
  });
});