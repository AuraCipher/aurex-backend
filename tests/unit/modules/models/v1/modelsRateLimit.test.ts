import { describe, it, expect } from "vitest";
import { modelsLimiter } from "../../../../../src/modules/models/v1/modelsRateLimit";

describe("modules/models/v1/modelsRateLimit", () => {
  it("modelsLimiter is defined and is a function", () => {
    expect(modelsLimiter).toBeDefined();
    expect(typeof modelsLimiter).toBe("function");
  });

  it("modelsLimiter is an express-rate-limit middleware", () => {
    expect(modelsLimiter).toBeInstanceOf(Function);
  });
});
