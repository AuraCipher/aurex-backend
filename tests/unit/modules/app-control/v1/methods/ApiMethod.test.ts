import { describe, it, expect } from "vitest";

describe("modules/app-control/v1/methods/ApiMethod", () => {
  it("returns 'not yet implemented' error", async () => {
    const { ApiMethod } = await import("../../../../../../src/modules/app-control/v1/methods/ApiMethod");
    const method = new ApiMethod();
    const result = await method.execute("send_message", { app: "telegram" });
    expect(result.success).toBe(false);
    expect(result.error).toContain("not yet implemented");
  });

  it("returns null data", async () => {
    const { ApiMethod } = await import("../../../../../../src/modules/app-control/v1/methods/ApiMethod");
    const method = new ApiMethod();
    const result = await method.execute("any_action", {});
    expect(result.data).toBeNull();
  });
});
