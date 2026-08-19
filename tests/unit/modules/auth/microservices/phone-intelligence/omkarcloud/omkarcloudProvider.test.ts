import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/phone-intelligence/omkarcloud (omkarcloud provider)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  async function loadProvider(opts: { key?: string } = {}) {
    vi.doMock("../../../../../../../src/shared/config/config", () => ({
      config: { omkarcloud_api_key: opts.key ?? "omk-key-456" },
    }));
    const mod = await import(
      "../../../../../../../src/modules/auth/microservices/phone-intelligence/omkarcloud/omkarcloudProvider"
    );
    return {
      omkarcloudPhoneProvider: mod.omkarcloudPhoneProvider,
      getOmkarcloudCallCount: mod.getOmkarcloudCallCount,
    };
  }

  it("no API key → not-configured result, NO network call, count stays 0", async () => {
    const { omkarcloudPhoneProvider, getOmkarcloudCallCount } = await loadProvider({ key: "" });
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getOmkarcloudCallCount()).toBe(0);
  });

  it("request shape: carrier-lookup-api.omkar.cloud/lookup?phone=+<e164> with API-Key header", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: true, line_type: "mobile" }),
    });
    await omkarcloudPhoneProvider.check("+14155551234");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      "https://carrier-lookup-api.omkar.cloud/lookup?phone=%2B14155551234"
    );
    expect(init).toEqual({ headers: { "API-Key": "omk-key-456" } });
  });

  it("line_type voip → isDisposable TRUE, confidence 1 (the disposable signal)", async () => {
    const { omkarcloudPhoneProvider, getOmkarcloudCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: true, line_type: "voip" }),
    });
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "omkarcloud",
    });
    expect(getOmkarcloudCallCount()).toBe(1);
  });

  it("line_type fixedvoip → normalized to voip, isDisposable TRUE (live-API variant)", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: true, line_type: "fixedvoip" }),
    });
    expect(await omkarcloudPhoneProvider.check("+14082292600")).toEqual({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "omkarcloud",
    });
  });

  it("line_type mobile → valid negative", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: true, line_type: "mobile", carrier: "Verizon" }),
    });
    expect(await omkarcloudPhoneProvider.check("+12128148373")).toEqual({
      isDisposable: false,
      lineType: "mobile",
      confidence: 0.5,
      source: "omkarcloud",
    });
  });

  it("line_type landline → valid negative", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: true, line_type: "landline" }),
    });
    expect(await omkarcloudPhoneProvider.check("+12125551234")).toEqual({
      isDisposable: false,
      lineType: "landline",
      confidence: 0.5,
      source: "omkarcloud",
    });
  });

  it("invalid number (is_valid_number false) → negative with confidence 0", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ is_valid_number: false, line_type: "unknown" }),
    });
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "omkarcloud",
    });
  });

  it("HTTP 401 / 429 → none, never throws, call counted", async () => {
    const { omkarcloudPhoneProvider, getOmkarcloudCallCount } = await loadProvider();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) });
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(getOmkarcloudCallCount()).toBe(2);
  });

  it("network failure → none, never throws", async () => {
    const { omkarcloudPhoneProvider } = await loadProvider();
    fetchMock.mockRejectedValue(new Error("socket hang up"));
    expect(await omkarcloudPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
  });
});