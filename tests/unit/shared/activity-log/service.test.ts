import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockQuery = vi.fn();

vi.mock("../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("shared/activity-log/service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("logEvent", () => {
    it("builds the INSERT with all 11 columns and coerced params", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      const { logEvent } = await import("../../../../src/shared/activity-log/service");

      await logEvent({
        userId: null,
        eventType: "login.new_device",
        category: "login",
        outcome: "success",
        ipAddress: "1.1.1.1",
        riskScore: 12,
        metadata: { device_fingerprint: "fp" },
      });

      expect(mockQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("user_id");
      expect(sql).toContain("event_type");
      expect(sql).toContain("category");
      expect(sql).toContain("outcome");
      expect(sql).toContain("ip_address");
      expect(sql).toContain("device_id");
      expect(sql).toContain("geo_city");
      expect(sql).toContain("geo_country");
      expect(sql).toContain("risk_score");
      expect(sql).toContain("metadata");
      expect(sql).toContain("user_visible");
      expect(sql).toContain("VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)");
      expect(params).toEqual([
        null,
        "login.new_device",
        "login",
        "success",
        "1.1.1.1",
        null,
        null,
        null,
        12,
        { device_fingerprint: "fp" },
        true,
      ]);
    });

    it("defaults undefined metadata to {} and undefined optional fields to null", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      const { logEvent } = await import("../../../../src/shared/activity-log/service");

      await logEvent({
        userId: 7,
        eventType: "login.success",
        category: "login",
        outcome: "success",
      });

      const params = mockQuery.mock.calls[0][1];
      expect(params).toEqual([
        7,
        "login.success",
        "login",
        "success",
        null,
        null,
        null,
        null,
        null,
        {},
        false,
      ]);
    });

    it("derives user_visible from the curated event-type vocabulary", async () => {
      mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
      const { logEvent } = await import("../../../../src/shared/activity-log/service");

      await logEvent({ userId: 1, eventType: "login.new_device", category: "login", outcome: "success" });
      await logEvent({ userId: 1, eventType: "login.success", category: "login", outcome: "success" });
      await logEvent({ userId: 1, eventType: "something.unknown", category: "security", outcome: "attempt" });

      expect(mockQuery.mock.calls[0][1][10]).toBe(true);
      expect(mockQuery.mock.calls[1][1][10]).toBe(false);
      expect(mockQuery.mock.calls[2][1][10]).toBe(false);
    });

    it("never throws when the pool rejects, logging [activity] + the event type", async () => {
      mockQuery.mockRejectedValueOnce(new Error("boom"));
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { logEvent } = await import("../../../../src/shared/activity-log/service");

      await expect(
        logEvent({ userId: 1, eventType: "login.success", category: "login", outcome: "success" })
      ).resolves.toBeUndefined();

      expect(consoleSpy).toHaveBeenCalledTimes(1);
      expect(consoleSpy.mock.calls[0][0]).toContain("[activity]");
      expect(consoleSpy.mock.calls[0][0]).toContain("login.success");
    });
  });

  describe("getSecurityActivity", () => {
    it("queries only privacy-safe fields with user_visible = true, plus display device/location", async () => {
      const rawRow = {
        id: 1,
        event_type: "login.new_device",
        category: "login",
        outcome: "success",
        created_at: new Date("2026-01-01"),
        device_name: "Samsung Galaxy S21",
        geo_city: "Rawalpindi",
        geo_country: "PK",
      };
      mockQuery
        .mockResolvedValueOnce({ rows: [rawRow] })
        .mockResolvedValueOnce({ rows: [{ count: "1" }] });

      const { getSecurityActivity } = await import("../../../../src/shared/activity-log/service");
      const page = await getSecurityActivity(7, { limit: 10, offset: 0 });

      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("WHERE user_id = $1 AND user_visible = true");
      expect(sql).toContain("ORDER BY created_at DESC");
      expect(sql).toContain("LIMIT $2 OFFSET $3");
      expect(sql).toContain("metadata->>'device_name' AS device_name");
      expect(sql).toContain("geo_city");
      expect(sql).toContain("geo_country");
      expect(sql).not.toContain("ip_address");
      expect(sql).not.toContain("risk_score");
      expect(params).toEqual([7, 10, 0]);

      expect(mockQuery.mock.calls[1][0]).toContain("WHERE user_id = $1 AND user_visible = true");
      expect(page).toEqual({
        rows: [
          {
            id: 1,
            event_type: "login.new_device",
            category: "login",
            outcome: "success",
            created_at: new Date("2026-01-01"),
            device_name: "Samsung Galaxy S21",
            geo_city: "Rawalpindi",
            geo_country: "PK",
          },
        ],
        total: 1,
      });
    });

    it("maps missing device_name to null", async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [
            {
              id: 2,
              event_type: "security.password_changed",
              category: "security",
              outcome: "success",
              created_at: new Date("2026-01-02"),
              device_name: null,
              geo_city: null,
              geo_country: null,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ count: "1" }] });

      const { getSecurityActivity } = await import("../../../../src/shared/activity-log/service");
      const page = await getSecurityActivity(7, { limit: 10, offset: 0 });

      expect(page.rows[0]).toEqual({
        id: 2,
        event_type: "security.password_changed",
        category: "security",
        outcome: "success",
        created_at: new Date("2026-01-02"),
        device_name: null,
        geo_city: null,
        geo_country: null,
      });
    });
  });

  describe("getFullActivityLog", () => {
    it("builds WHERE clauses per supplied filter with positional params", async () => {
      const row = {
        id: 1,
        user_id: 1,
        event_type: "login.success",
        category: "login",
        outcome: "success",
        ip_address: "1.1.1.1",
        device_id: null,
        geo_city: null,
        geo_country: null,
        risk_score: null,
        metadata: {},
        user_visible: false,
        created_at: new Date("2026-01-01"),
      };
      mockQuery
        .mockResolvedValueOnce({ rows: [row] })
        .mockResolvedValueOnce({ rows: [{ count: "1" }] });

      const { getFullActivityLog } = await import("../../../../src/shared/activity-log/service");
      const page = await getFullActivityLog(
        {
          userId: 1,
          eventType: "login.success",
          category: "login",
          outcome: "failure",
          from: "2026-01-01",
          to: "2026-01-02",
        },
        { limit: 50, offset: 0 }
      );

      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain(
        "WHERE user_id = $1 AND event_type = $2 AND category = $3 AND outcome = $4 AND created_at >= $5 AND created_at <= $6"
      );
      expect(sql).toContain("LIMIT $7 OFFSET $8");
      expect(params).toEqual([
        1,
        "login.success",
        "login",
        "failure",
        "2026-01-01",
        "2026-01-02",
        50,
        0,
      ]);
      // count query reuses only the filter params, not limit/offset
      expect(mockQuery.mock.calls[1][1]).toEqual([
        1,
        "login.success",
        "login",
        "failure",
        "2026-01-01",
        "2026-01-02",
      ]);
      expect(page.total).toBe(1);
    });

    it("clamps limit to the 200 cap", async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: "0" }] });

      const { getFullActivityLog } = await import("../../../../src/shared/activity-log/service");
      await getFullActivityLog({}, { limit: 500, offset: 0 });

      expect(mockQuery.mock.calls[0][1]).toEqual([200, 0]);
      expect(mockQuery.mock.calls[0][0]).toContain("LIMIT $1 OFFSET $2");
    });

    it("maps string risk_score to number and returns total from COUNT", async () => {
      mockQuery
        .mockResolvedValueOnce({
          rows: [
            {
              id: 1,
              user_id: 1,
              event_type: "login.blocked",
              category: "login",
              outcome: "blocked",
              ip_address: "1.1.1.1",
              device_id: null,
              geo_city: null,
              geo_country: null,
              risk_score: "42.5",
              metadata: {},
              user_visible: false,
              created_at: new Date("2026-01-01"),
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [{ count: "17" }] });

      const { getFullActivityLog } = await import("../../../../src/shared/activity-log/service");
      const page = await getFullActivityLog({}, { limit: 50, offset: 0 });

      expect(page.rows[0].risk_score).toBe(42.5);
      expect(page.total).toBe(17);
    });
  });
});
