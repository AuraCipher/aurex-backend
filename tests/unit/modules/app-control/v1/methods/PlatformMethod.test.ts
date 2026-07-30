import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGetAndroidPackage = vi.fn();
vi.mock("../../../../../../src/modules/app-control/v1/androidRegistry", () => ({
  getAndroidPackage: mockGetAndroidPackage,
}));

describe("modules/app-control/v1/methods/PlatformMethod", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns error when app name is missing", async () => {
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("open", {});
    expect(result.success).toBe(false);
    expect(result.error).toContain("App name");
  });

  it("returns error when Android package not found", async () => {
    mockGetAndroidPackage.mockReturnValueOnce(null);
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("open", { app: "unknown" });
    expect(result.success).toBe(false);
    expect(result.error).toContain("Unknown");
  });

  it("returns PLATFORM_INTENT directive with OPEN_APP action", async () => {
    mockGetAndroidPackage.mockReturnValueOnce("com.whatsapp");
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("open", { app: "whatsapp" });
    expect(result.success).toBe(true);
    expect(result.directive?.type).toBe("PLATFORM_INTENT");
    expect(result.directive?.action).toBe("OPEN_APP");
    expect(result.directive?.target).toBe("com.whatsapp");
  });

  it("uses appName param when app is not present", async () => {
    mockGetAndroidPackage.mockReturnValueOnce("com.instagram.android");
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("open", { appName: "instagram" });
    expect(result.success).toBe(true);
  });

  it("maps camera action to LAUNCH_CAMERA", async () => {
    mockGetAndroidPackage.mockReturnValueOnce("android.media.action.IMAGE_CAPTURE");
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("camera", { app: "camera" });
    expect(result.directive?.action).toBe("LAUNCH_CAMERA");
  });

  it("maps send_message action to SEND_INTENT_MESSAGE", async () => {
    mockGetAndroidPackage.mockReturnValueOnce("com.whatsapp");
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("send_message", { app: "whatsapp" });
    expect(result.directive?.action).toBe("SEND_INTENT_MESSAGE");
  });

  it("includes params in directive", async () => {
    mockGetAndroidPackage.mockReturnValueOnce("com.whatsapp");
    const { PlatformMethod } = await import("../../../../../../src/modules/app-control/v1/methods/PlatformMethod");
    const method = new PlatformMethod();
    const result = await method.execute("open", { app: "whatsapp", extra: true });
    expect(result.directive?.params).toEqual({ app: "whatsapp", extra: true });
  });
});
