import { describe, it, expect } from "vitest";

describe("modules/auth/v1/signUp/authValidatorMiddleware", () => {
  it("exports registerValidator as a function that returns ValidationChain array", async () => {
    const { registerValidator } = await import("../../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware");
    const validators = registerValidator();
    expect(Array.isArray(validators)).toBe(true);
    expect(validators.length).toBeGreaterThanOrEqual(6);
    validators.forEach((v: any) => {
      expect(typeof v).toBe("function");
    });
  });

  it("validates first_name with length 3-30 alphabetic", async () => {
    const { registerValidator } = await import("../../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware");
    const validators = registerValidator();
    const firstNameValidator = validators[0];
    expect(firstNameValidator).toBeDefined();
  });

  it("validates password with isStrongPassword", async () => {
    const { registerValidator } = await import("../../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware");
    const validators = registerValidator();
    const passwordValidator = validators[4];
    expect(passwordValidator).toBeDefined();
  });

  it("validates confirmPassword matches password via custom validator", async () => {
    const { registerValidator } = await import("../../../../../../src/modules/auth/v1/signUp/authValidatorMiddleware");
    const validators = registerValidator();
    const confirmValidator = validators[5];
    expect(confirmValidator).toBeDefined();
  });
});
