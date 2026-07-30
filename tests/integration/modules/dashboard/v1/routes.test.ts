import { describe, it, expect, vi, beforeEach } from "vitest";

describe("integration/modules/dashboard/v1/routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("dashboard router imports without error", async () => {
    const dashboardRouter = await import("../../../../../src/modules/dashboard/v1/routes");
    expect(dashboardRouter.default).toBeDefined();
    expect(typeof dashboardRouter.default).toBe("function");
  });
});
