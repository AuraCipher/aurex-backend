import { describe, it, expect } from "vitest";
import { appControlLimiter } from "../../../../../src/modules/app-control/v1/appControlRateLimit";

describe("modules/app-control/v1/appControlRateLimit", () => {
  it("appControlLimiter is defined and is a function", () => {
    expect(appControlLimiter).toBeDefined();
    expect(typeof appControlLimiter).toBe("function");
  });

  it("appControlLimiter is an express-rate-limit middleware", () => {
    expect(appControlLimiter).toBeInstanceOf(Function);
  });
});
