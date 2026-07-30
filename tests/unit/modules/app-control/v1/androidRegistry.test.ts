import { describe, it, expect } from "vitest";

describe("modules/app-control/v1/androidRegistry", () => {
  it("getAndroidPackage returns correct package for known apps", async () => {
    const { getAndroidPackage } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    expect(getAndroidPackage("whatsapp")).toBe("com.whatsapp");
    expect(getAndroidPackage("instagram")).toBe("com.instagram.android");
    expect(getAndroidPackage("youtube")).toBe("com.google.android.youtube");
    expect(getAndroidPackage("pubg")).toBe("com.tencent.ig");
    expect(getAndroidPackage("clash_of_clans")).toBe("com.supercell.clashofclans");
  });

  it("getAndroidPackage is case-insensitive", async () => {
    const { getAndroidPackage } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    expect(getAndroidPackage("WhatsApp")).toBe("com.whatsapp");
    expect(getAndroidPackage("INSTAGRAM")).toBe("com.instagram.android");
  });

  it("getAndroidPackage returns null for unknown apps", async () => {
    const { getAndroidPackage } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    expect(getAndroidPackage("nonexistent-app")).toBeNull();
  });

  it("maps 'x' to twitter package", async () => {
    const { getAndroidPackage } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    expect(getAndroidPackage("x")).toBe("com.twitter.android");
  });

  it("returns package for camera action", async () => {
    const { getAndroidPackage } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    expect(getAndroidPackage("camera")).toBe("android.media.action.IMAGE_CAPTURE");
  });

  it("has complete app list with all expected entries", async () => {
    const { androidAppPackages } = await import("../../../../../src/modules/app-control/v1/androidRegistry");
    const expected = ["whatsapp", "instagram", "snapchat", "facebook", "youtube", "linkedin", "pubg", "clash_of_clans"];
    for (const app of expected) {
      expect(androidAppPackages[app]).toBeDefined();
    }
  });
});
