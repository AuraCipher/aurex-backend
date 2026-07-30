import { describe, it, expect } from "vitest";

describe("modules/app-control/v1/methods/SeleniumMethod", () => {
  it("returns 'not yet implemented' error", async () => {
    const { SeleniumMethod } = await import("../../../../../../src/modules/app-control/v1/methods/SeleniumMethod");
    const method = new SeleniumMethod();
    const result = await method.execute("open_url", {});
    expect(result.success).toBe(false);
    expect(result.error).toContain("not yet implemented");
  });

  it("returns null data", async () => {
    const { SeleniumMethod } = await import("../../../../../../src/modules/app-control/v1/methods/SeleniumMethod");
    const method = new SeleniumMethod();
    const result = await method.execute("any_action", {});
    expect(result.data).toBeNull();
  });
});
