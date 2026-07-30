import { describe, it, expect } from "vitest";

describe("modules/app-control/v1/registry", () => {
  it("getControlMethod returns 'platform' for platform apps", async () => {
    const { getControlMethod } = await import("../../../../../src/modules/app-control/v1/registry");
    expect(getControlMethod("whatsapp")).toBe("platform");
    expect(getControlMethod("instagram")).toBe("platform");
    expect(getControlMethod("youtube")).toBe("platform");
  });

  it("getControlMethod returns 'api' for api apps", async () => {
    const { getControlMethod } = await import("../../../../../src/modules/app-control/v1/registry");
    expect(getControlMethod("telegram")).toBe("api");
    expect(getControlMethod("discord")).toBe("api");
  });

  it("getControlMethod is case-insensitive", async () => {
    const { getControlMethod } = await import("../../../../../src/modules/app-control/v1/registry");
    expect(getControlMethod("WhatsApp")).toBe("platform");
  });

  it("getControlMethod returns null for unsupported apps", async () => {
    const { getControlMethod } = await import("../../../../../src/modules/app-control/v1/registry");
    expect(getControlMethod("unknown-app")).toBeNull();
  });

  it("getSupportedApps returns all app names", async () => {
    const { getSupportedApps } = await import("../../../../../src/modules/app-control/v1/registry");
    const apps = getSupportedApps();
    expect(apps).toContain("whatsapp");
    expect(apps).toContain("telegram");
    expect(apps.length).toBeGreaterThanOrEqual(9);
  });

  it("getRegistryDetails returns app-method mapping", async () => {
    const { getRegistryDetails } = await import("../../../../../src/modules/app-control/v1/registry");
    const details = getRegistryDetails();
    expect(details["whatsapp"]).toBe("platform");
    expect(details["telegram"]).toBe("api");
    expect(details["discord"]).toBe("api");
    expect(Object.keys(details).length).toBeGreaterThanOrEqual(9);
  });
});
