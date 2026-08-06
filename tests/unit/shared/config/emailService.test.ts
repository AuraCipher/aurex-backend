import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockConfig } = vi.hoisted(() => ({
  mockConfig: {
    email_delivery_mode: "console",
    smtp_host: undefined as string | undefined,
    smtp_port: 587,
    smtp_user: undefined as string | undefined,
    smtp_pass: undefined as string | undefined,
    email_from: "aurex@localhost",
    otp_ttl_minutes: 10,
  },
}));

vi.mock("../../../../src/shared/config/config", () => ({ config: mockConfig }));

describe("shared/config/emailService", () => {
  beforeEach(() => {
    vi.resetModules();
    mockConfig.email_delivery_mode = "console";
  });

  it("sendNotificationEmail logs a [MAIL-CONSOLE] line in console mode", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { sendNotificationEmail } = await import(
      "../../../../src/shared/config/emailService"
    );
    await sendNotificationEmail("test@example.com", "New device", "trust link text");
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining("[MAIL-CONSOLE] to=<test@example.com>")
    );
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining("subject=<New device>")
    );
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("text=<trust link text>"));
    logSpy.mockRestore();
  });

  it("sendNotificationEmail throws a clear error in smtp mode without credentials", async () => {
    mockConfig.email_delivery_mode = "smtp";
    const { sendNotificationEmail } = await import(
      "../../../../src/shared/config/emailService"
    );
    await expect(sendNotificationEmail("a@b.co", "s", "t")).rejects.toThrow(
      "SMTP email delivery requires"
    );
  });

  it("sendOtp (existing contract) is unchanged: console logs otp=<...>", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { sendOtp } = await import("../../../../src/shared/config/emailService");
    await sendOtp("test@example.com", "123456");
    expect(logSpy).toHaveBeenCalledWith("[MAIL-CONSOLE] to=<test@example.com> otp=<123456>");
    logSpy.mockRestore();
  });
});