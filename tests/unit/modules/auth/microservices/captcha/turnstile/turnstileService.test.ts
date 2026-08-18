import { describe, it, expect, vi, beforeEach } from "vitest";

const mockFetch = vi.fn();

vi.stubGlobal("fetch", mockFetch);

vi.mock("../../../../../../../src/shared/config/config", () => ({
  config: {
    turnstile_secret_key: "1x0000000000000000000000000000000AA",
    captcha_enabled: true,
    captcha_fail_open: false,
  },
}));

describe("shared/captcha/turnstileService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-import to pick up config mock; fail_open tests may re-mock.
  });

  async function load(failOpen = false) {
    vi.resetModules();
    vi.doMock("../../../../../../../src/shared/config/config", () => ({
      config: {
        turnstile_secret_key: "1x0000000000000000000000000000000AA",
        captcha_enabled: true,
        captcha_fail_open: failOpen,
      },
    }));
    return import("../../../../../../../src/modules/auth/microservices/captcha/turnstile/turnstileService");
  }

  it("missing token variants → missing_token, no fetch", async () => {
    const { verifyTurnstileToken } = await load();
    for (const token of [undefined, null, "", "   "]) {
      const r = await verifyTurnstileToken(token as never, "1.2.3.4");
      expect(r).toEqual({ success: false, errorCode: "missing_token" });
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("success with action login", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, action: "login" }),
    });
    const { verifyTurnstileToken } = await load();
    const r = await verifyTurnstileToken("tok", "1.2.3.4");
    expect(r).toEqual({ success: true, errorCode: null });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body.remoteip).toBe("1.2.3.4");
    expect(body.idempotency_key).toEqual(expect.any(String));
  });

  it("success with action absent", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    const { verifyTurnstileToken } = await load();
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: true,
      errorCode: null,
    });
  });

  it("action mismatch → invalid_token", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, action: "register" }),
    });
    const { verifyTurnstileToken } = await load();
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "invalid_token",
    });
  });

  it("maps timeout-or-duplicate", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["timeout-or-duplicate"],
      }),
    });
    const { verifyTurnstileToken } = await load();
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "expired_or_replayed_token",
    });
  });

  it("maps invalid-input-response", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["invalid-input-response"],
      }),
    });
    const { verifyTurnstileToken } = await load();
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "invalid_token",
    });
  });

  it("maps missing-input-response", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["missing-input-response"],
      }),
    });
    const { verifyTurnstileToken } = await load();
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "missing_token",
    });
  });

  it("internal-error fail-closed → service_error", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["internal-error"],
      }),
    });
    const { verifyTurnstileToken } = await load(false);
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "service_error",
    });
  });

  it("internal-error fail-open → success", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        "error-codes": ["internal-error"],
      }),
    });
    const { verifyTurnstileToken } = await load(true);
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: true,
      errorCode: null,
    });
  });

  it("network throw fail-closed → service_error", async () => {
    mockFetch.mockRejectedValue(new Error("network"));
    const { verifyTurnstileToken } = await load(false);
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "service_error",
    });
  });

  it("network throw fail-open → success", async () => {
    mockFetch.mockRejectedValue(new Error("network"));
    const { verifyTurnstileToken } = await load(true);
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: true,
      errorCode: null,
    });
  });

  it("HTTP non-200 → service_error", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500 });
    const { verifyTurnstileToken } = await load(false);
    expect(await verifyTurnstileToken("tok", "1.2.3.4")).toEqual({
      success: false,
      errorCode: "service_error",
    });
  });
});
