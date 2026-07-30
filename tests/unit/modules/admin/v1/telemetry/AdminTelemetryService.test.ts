import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("../../../../../../src/shared/config/config", () => ({
  getRequiredEnv: vi.fn(() => "http://localhost:18000"),
}));

vi.mock("os", async (importOriginal) => ({
  ...(await importOriginal<typeof import("os")>()),
  loadavg: vi.fn(() => [0.5, 0.3, 0.2]),
  totalmem: vi.fn(() => 8589934592),
  freemem: vi.fn(() => 4294967296),
  uptime: vi.fn(() => 3600),
}));

describe("modules/admin/v1/telemetry/AdminTelemetryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAdminStats returns counts of all entities", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "10" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "100" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "5" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "200" }] });
    const service = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryService");
    const result = await service.getAdminStats();
    expect(result.users).toBe(10);
    expect(result.notes).toBe(100);
    expect(result.vaults).toBe(5);
    expect(result.passwords).toBe(200);
  });

  it("getRegistrationTrends returns daily registration data", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ date: new Date(), count: "5" }] });
    const service = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryService");
    const result = await service.getRegistrationTrends(7);
    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("DATE_TRUNC"),
      [7]
    );
  });

  it("getVoiceVerificationStats returns success/failure counts", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ success_count: "80", failure_count: "20" }] });
    const service = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryService");
    const result = await service.getVoiceVerificationStats();
    expect(result.success).toBe(80);
    expect(result.failure).toBe(20);
  });

  it("getSystemTelemetry returns system metrics", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ status: "ok" }),
    });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "5" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ max_connections: "100" }] });
    const service = await import("../../../../../../src/modules/admin/v1/telemetry/AdminTelemetryService");
    const result = await service.getSystemTelemetry();
    expect(result).toHaveProperty("db_link_load");
    expect(result).toHaveProperty("ai_svc_latency");
    expect(result).toHaveProperty("cpu_usage");
    expect(result).toHaveProperty("memory_usage");
    expect(result).toHaveProperty("uptime");
  });
});
