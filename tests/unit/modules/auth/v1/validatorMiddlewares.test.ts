import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/auth/v1/validatorMiddlewares", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({
      body: {
        first_name: "John",
        last_name: "Doe",
        email: "john@example.com",
        username: "johndoe",
        password: "StrongPass1!",
        confirmPassword: "StrongPass1!",
        accepted_terms: true,
      },
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
  });

  describe("registerValidator", () => {
    it("all valid fields pass validation", async () => {
      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      expect(errors.isEmpty()).toBe(true);
    });

    it("first_name fails validation: empty", async () => {
      mockReq.body.first_name = "";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      expect(errors.isEmpty()).toBe(false);
      const firstNameErrors = errors.array().filter((e: any) => e.path === "first_name");
      expect(firstNameErrors.length).toBeGreaterThan(0);
    });

    it("first_name fails validation: too short", async () => {
      mockReq.body.first_name = "ab";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const firstNameErrors = errors.array().filter((e: any) => e.path === "first_name");
      expect(firstNameErrors.length).toBeGreaterThan(0);
    });

    it("first_name fails validation: non-alpha characters", async () => {
      mockReq.body.first_name = "John1";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const firstNameErrors = errors.array().filter((e: any) => e.path === "first_name");
      expect(firstNameErrors.length).toBeGreaterThan(0);
    });

    it("email fails validation: invalid format", async () => {
      mockReq.body.email = "not-an-email";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const emailErrors = errors.array().filter((e: any) => e.path === "email");
      expect(emailErrors.length).toBeGreaterThan(0);
    });

    it("username fails validation: empty", async () => {
      mockReq.body.username = "";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const usernameErrors = errors.array().filter((e: any) => e.path === "username");
      expect(usernameErrors.length).toBeGreaterThan(0);
    });

    it("username fails validation: invalid characters", async () => {
      mockReq.body.username = "user name!";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const usernameErrors = errors.array().filter((e: any) => e.path === "username");
      expect(usernameErrors.length).toBeGreaterThan(0);
    });

    it("password fails: not strong (missing uppercase)", async () => {
      mockReq.body.password = "password1!";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const passwordErrors = errors.array().filter((e: any) => e.path === "password");
      expect(passwordErrors.length).toBeGreaterThan(0);
    });

    it("password fails: not strong (missing symbol)", async () => {
      mockReq.body.password = "Password1";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const passwordErrors = errors.array().filter((e: any) => e.path === "password");
      expect(passwordErrors.length).toBeGreaterThan(0);
    });

    it("confirmPassword fails: does not match", async () => {
      mockReq.body.confirmPassword = "DifferentPass1!";

      const { registerValidator } = await import(
        "../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware"
      );
      const { validationResult } = await import("express-validator");

      const validators = registerValidator();
      for (const v of validators) {
        await v.run(mockReq);
      }

      const errors = validationResult(mockReq);
      const confirmErrors = errors.array().filter((e: any) => e.path === "confirmPassword");
      expect(confirmErrors.length).toBeGreaterThan(0);
    });
  });
});
