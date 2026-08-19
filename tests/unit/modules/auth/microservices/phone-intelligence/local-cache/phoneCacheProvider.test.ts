import { describe, it, expect, vi, beforeEach } from "vitest";

describe("modules/auth/microservices/phone-intelligence/local-cache (cache provider)", () => {
  let mockQuery: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    mockQuery = vi.fn();
    vi.doMock("../../../../../../../src/shared/db/pool", () => ({
      pool: { query: mockQuery },
    }));
  });

  async function loadCache() {
    return import(
      "../../../../../../../src/modules/auth/microservices/phone-intelligence/local-cache/phoneCacheProvider"
    );
  }

  it("prefix derivation: first 6 digits of E.164 digit string", async () => {
    const { toE164Digits, prefixOf } = await loadCache();
    expect(toE164Digits("+1 (415) 555-1234")).toBe("14155551234");
    expect(prefixOf("+14155551234")).toBe("141555");
    expect(prefixOf("03001234567")).toBe("030012");
    expect(toE164Digits("1-800-FLOWERS")).toBe("1800");
  });

  it("cache miss (no row / expired) → null", async () => {
    const { getCachedPhoneIntel } = await loadCache();
    mockQuery.mockResolvedValue({ rows: [] });
    expect(await getCachedPhoneIntel("+14155551234")).toBeNull();
    const [sql, params] = mockQuery.mock.calls[0]!;
    expect(String(sql)).toContain("expires_at > NOW()");
    expect(params).toEqual(["141555"]);
  });

  it("cache hit → mapped result with source local-cache", async () => {
    const { getCachedPhoneIntel } = await loadCache();
    mockQuery.mockResolvedValue({
      rows: [
        {
          prefix: "141555",
          is_disposable: true,
          line_type: "voip",
          confidence: 1,
          confirmed_at: "2026-08-01T00:00:00Z",
        },
      ],
    });
    const hit = await getCachedPhoneIntel("+14155551234");
    expect(hit).toEqual({
      prefix: "141555",
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "local-cache",
      confirmedAt: new Date("2026-08-01T00:00:00Z"),
    });
  });

  it("cache write: UPSERT keyed by prefix with 90-day TTL (expires_at > NOW() enforced in SQL)", async () => {
    const { cachePhoneIntel } = await loadCache();
    await cachePhoneIntel("+14155551234", {
      isDisposable: true,
      lineType: "voip",
      confidence: 1,
      source: "omkarcloud",
    });
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = mockQuery.mock.calls[0]!;
    expect(String(sql)).toContain("ON CONFLICT (prefix) DO UPDATE");
    expect(String(sql)).toContain("NOW() + ($6 || ' milliseconds')::interval");
    expect(params).toEqual([
      "141555",
      true,
      "voip",
      1,
      "omkarcloud",
      90 * 24 * 60 * 60 * 1000,
    ]);
  });
});