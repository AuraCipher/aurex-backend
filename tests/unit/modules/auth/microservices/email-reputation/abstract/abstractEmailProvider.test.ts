import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type FetchMock = ReturnType<typeof vi.fn>;

const mockFetch = vi.fn<() => Promise<Partial<Response>>>();

async function loadProvider(opts: { key?: string } = {}) {
  vi.doMock("../../../../../../../src/shared/config/config", () => ({
    config: {
      abstract_email_api_key: opts.key || "",
      email_reputation_enable_smtp: false,
    },
  }));
  return import(
    "../../../../../../../src/modules/auth/microservices/email-reputation/abstract/abstractEmailProvider"
  );
}

const okJson = (body: Record<string, unknown>) => ({
  status: 200,
  ok: true,
  json: async () => body,
});

describe("modules/auth/microservices/email-reputation/abstract (Abstract Email Reputation provider)", () => {
  beforeEach(() => {
    vi.resetModules();
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("no key → none, no network", async () => {
    const { abstractEmailProvider } = await loadProvider({ key: "" });
    expect(await abstractEmailProvider.check("asdf@gmail.com")).toEqual({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: null,
      source: "none",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("builds the documented request shape", async () => {
    const { abstractEmailProvider } = await loadProvider({ key: "testkey123" });
    mockFetch.mockResolvedValue(okJson({}));
    await abstractEmailProvider.check("john@example.com");
    const [url] = mockFetch.mock.calls[0]!;
    expect(String(url)).toContain("https://emailreputation.abstractapi.com/v1/");
    expect(String(url)).toContain("api_key=testkey123");
    expect(String(url)).toContain("email=john%40example.com");
  });

  it("deliverable → pass with score", async () => {
    const { abstractEmailProvider } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue(
      okJson({
        email_address: "john@example.com",
        email_deliverability: { status: "deliverable", status_detail: "valid_email" },
        email_quality: { score: 0.8, is_disposable: false },
      })
    );
    expect(await abstractEmailProvider.check("john@example.com")).toEqual({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: 0.8,
      source: "abstract",
    });
  });

  it("undeliverable → invalid", async () => {
    const { abstractEmailProvider } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue(
      okJson({
        email_deliverability: { status: "undeliverable", status_detail: "invalid_mailbox" },
        email_quality: { score: 0.0, is_disposable: false },
      })
    );
    const result = await abstractEmailProvider.check("nobody@example.com");
    expect(result.isValid).toBe(false);
    expect(result.deliverabilityScore).toBe(0);
    expect(result.source).toBe("abstract");
  });

  it("disposable flag from email_quality.is_disposable", async () => {
    const { abstractEmailProvider } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue(
      okJson({
        email_deliverability: { status: "unknown" },
        email_quality: { score: 0.2, is_disposable: true },
      })
    );
    const result = await abstractEmailProvider.check("x@yopmail.com");
    expect(result.isDisposable).toBe(true);
  });

  it("HTTP 422 → circuit breaker, subsequent checks skip network", async () => {
    const { abstractEmailProvider, resetAbstractEmailState } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue({ status: 422, ok: false });
    const first = await abstractEmailProvider.check("a@b.com");
    expect(first.source).toBe("none");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const second = await abstractEmailProvider.check("c@d.com");
    expect(second.source).toBe("none");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    resetAbstractEmailState();
  });

  it("HTTP 429 → same breaker behaviour", async () => {
    const { abstractEmailProvider, resetAbstractEmailState } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue({ status: 429, ok: false });
    await abstractEmailProvider.check("a@b.com");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await abstractEmailProvider.check("c@d.com");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    resetAbstractEmailState();
  });

  it("401 / network error → none, no breaker", async () => {
    const { abstractEmailProvider, resetAbstractEmailState } = await loadProvider({ key: "k" });
    mockFetch.mockResolvedValue({ status: 401, ok: false });
    expect((await abstractEmailProvider.check("a@b.com")).source).toBe("none");
    mockFetch.mockRejectedValueOnce(new Error("network down"));
    expect((await abstractEmailProvider.check("c@d.com")).source).toBe("none");
    resetAbstractEmailState();
  });

  it("concurrent checks never exceed 1 request/second spacing", async () => {
    const { abstractEmailProvider, resetAbstractEmailState, getAbstractEmailCallCount } =
      await loadProvider({ key: "k" });
    const callTimestamps: number[] = [];
    mockFetch.mockImplementation(async () => {
      callTimestamps.push(Date.now());
      return okJson({});
    });
    const results = await Promise.all([
      abstractEmailProvider.check("a@example.com"),
      abstractEmailProvider.check("b@example.com"),
      abstractEmailProvider.check("c@example.com"),
    ]);
    expect(results.every((r) => r.source === "abstract")).toBe(true);
    const gaps: number[] = [];
    for (let i = 1; i < callTimestamps.length; i += 1) {
      gaps.push(callTimestamps[i]! - callTimestamps[i - 1]!);
    }
    expect(gaps.every((g) => g >= 1000)).toBe(true);
    expect(getAbstractEmailCallCount()).toBe(3);
    resetAbstractEmailState();
  });
});