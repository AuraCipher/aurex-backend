import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/phone-intelligence/abstract (Abstract Phone Validation provider)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  async function loadProvider(opts: { key?: string } = {}) {
    vi.doMock("../../../../../../../src/shared/config/config", () => ({
      config: { abstract_phone_api_key: opts.key ?? "phone-key-123" },
    }));
    const mod = await import(
      "../../../../../../../src/modules/auth/microservices/phone-intelligence/abstract/abstractPhoneProvider"
    );
    return {
      abstractPhoneProvider: mod.abstractPhoneProvider,
      getAbstractPhoneCallCount: mod.getAbstractPhoneCallCount,
      resetAbstractPhoneState: mod.resetAbstractPhoneState,
    };
  }

  it("no API key → not-configured result, NO network call, count stays 0", async () => {
    const { abstractPhoneProvider, getAbstractPhoneCallCount } = await loadProvider({ key: "" });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getAbstractPhoneCallCount()).toBe(0);
  });

  it("request shape: phoneintelligence.abstractapi.com/v1/?api_key=..&phone=<digits>", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_number: "14155551234",
        phone_carrier: { line_type: "mobile" },
        phone_validation: { is_valid: true, is_voip: false },
        phone_risk: { is_disposable: false },
      }),
    });
    await abstractPhoneProvider.check("+1 (415) 555-1234");
    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toBe(
      "https://phoneintelligence.abstractapi.com/v1/?api_key=phone-key-123&phone=14155551234"
    );
  });

  it("line_type mobile → lineType mobile, isDisposable false (no voip flags)", async () => {
    const { abstractPhoneProvider, getAbstractPhoneCallCount } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_carrier: { line_type: "mobile" },
        phone_validation: { is_valid: true, is_voip: false },
        phone_risk: { is_disposable: false },
      }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "mobile",
      confidence: 0.5,
      source: "abstract",
    });
    expect(getAbstractPhoneCallCount()).toBe(1);
  });

  it("line_type landline → lineType landline", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_carrier: { line_type: "landline" },
        phone_validation: { is_valid: true, is_voip: false },
        phone_risk: { is_disposable: false },
      }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "landline",
      confidence: 0.5,
      source: "abstract",
    });
  });

  it("line_type voip → lineType voip, isDisposable TRUE, confidence 1", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_carrier: { line_type: "voip" },
        phone_validation: { is_valid: true, is_voip: false },
        phone_risk: { is_disposable: false },
      }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "abstract",
    });
  });

  it("phone_risk.is_disposable:true → isDisposable TRUE regardless of line type", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_carrier: { line_type: "mobile" },
        phone_validation: { is_valid: true, is_voip: false },
        phone_risk: { is_disposable: true },
      }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "mobile",
      confidence: 1,
      source: "abstract",
    });
  });

  it("phone_validation.is_voip:true → isDisposable TRUE", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({
        phone_carrier: { line_type: "mobile" },
        phone_validation: { is_valid: true, is_voip: true },
        phone_risk: { is_disposable: false },
      }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: true,
      lineType: "mobile",
      confidence: 1,
      source: "abstract",
    });
  });

  it("other documented types (toll_free/personal/pager/unknown) → unknown", async () => {
    const { abstractPhoneProvider } = await loadProvider();
    const types = ["toll_free", "personal", "pager", "unknown"];
    let idx = 0;
    fetchMock.mockImplementation(async () => {
      const type = types[idx] ?? "unknown";
      idx += 1;
      return {
        status: 200,
        ok: true,
        json: async () => ({
          phone_carrier: { line_type: type },
          phone_validation: { is_valid: true, is_voip: false },
          phone_risk: { is_disposable: false },
        }),
      };
    });
    for (const type of ["toll_free", "personal", "pager", "unknown"]) {
      expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
        isDisposable: false,
        lineType: "unknown",
        confidence: 0,
        source: "abstract",
      });
    }
  }, 20000);

  it("HTTP 422 quota reached → none + circuit breaker skips next call", async () => {
    const { abstractPhoneProvider, getAbstractPhoneCallCount, resetAbstractPhoneState } = await loadProvider();
    fetchMock.mockResolvedValue({
      status: 422,
      ok: false,
      json: async () => ({ error: { code: "USAGE_EXCEEDED" } }),
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(getAbstractPhoneCallCount()).toBe(1);
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resetAbstractPhoneState();
  });

  it("HTTP 429 rate limit → none + circuit breaker", async () => {
    const { abstractPhoneProvider, getAbstractPhoneCallCount, resetAbstractPhoneState } = await loadProvider();
    fetchMock.mockResolvedValue({ status: 429, ok: false, json: async () => ({}) });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(getAbstractPhoneCallCount()).toBe(1);
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resetAbstractPhoneState();
  });

  it("HTTP 401 / network failure → none, never throws, call counted", async () => {
    const { abstractPhoneProvider, getAbstractPhoneCallCount, resetAbstractPhoneState } = await loadProvider();
    fetchMock.mockResolvedValueOnce({ status: 401, ok: false, json: async () => ({}) });
    fetchMock.mockRejectedValueOnce(new Error("ECONNRESET"));
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(await abstractPhoneProvider.check("+14155551234")).toEqual({
      isDisposable: false,
      lineType: "unknown",
      confidence: 0,
      source: "none",
    });
    expect(getAbstractPhoneCallCount()).toBe(2);
    resetAbstractPhoneState();
  });

  it("rate limit: 3 concurrent checks space requests ≥1000ms apart (docs: 1 req/sec free)", async () => {
    const { abstractPhoneProvider, resetAbstractPhoneState } = await loadProvider();
    const callTimes: number[] = [];
    fetchMock.mockImplementation(async () => {
      callTimes.push(Date.now());
      return {
        status: 200,
        ok: true,
        json: async () => ({
          phone_carrier: { line_type: "mobile" },
          phone_validation: { is_valid: true, is_voip: false },
          phone_risk: { is_disposable: false },
        }),
      };
    });
    await Promise.all([
      abstractPhoneProvider.check("+14155550001"),
      abstractPhoneProvider.check("+14155550002"),
      abstractPhoneProvider.check("+14155550003"),
    ]);
    expect(callTimes).toHaveLength(3);
    expect(callTimes[1]! - callTimes[0]!).toBeGreaterThanOrEqual(950);
    expect(callTimes[2]! - callTimes[1]!).toBeGreaterThanOrEqual(950);
    resetAbstractPhoneState();
  });
});