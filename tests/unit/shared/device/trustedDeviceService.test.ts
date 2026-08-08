import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const { mockConfig } = vi.hoisted(() => ({
  mockConfig: { alert_ttl_minutes: 30 },
}));

vi.mock("../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("../../../../src/shared/config/config", () => ({ config: mockConfig }));

const GEO = { lat: 33.69, lon: 73.05, city: "Islamabad", country: "PK", asn: "45678" };

const DEVICE_ROW = {
  id: 5,
  user_id: 1,
  device_fingerprint: "fp-abc",
  first_seen_at: new Date("2026-01-01"),
  last_seen_at: new Date("2026-01-02"),
  last_ip: "1.1.1.1",
  last_asn: null,
  last_city: "Islamabad",
  last_country: "PK",
  last_lat: 33.69,
  last_lon: 73.05,
  trust_status: "trusted",
  is_current: true,
};

describe("shared/device/trustedDeviceService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("findTrustedDevice returns the matching row or null", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [DEVICE_ROW] });
    const { findTrustedDevice } = await import("../../../../src/shared/device/trustedDeviceService");
    await expect(findTrustedDevice(1, "fp-abc")).resolves.toEqual(DEVICE_ROW);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("FROM trusted_devices"),
      [1, "fp-abc"]
    );

    mockQuery.mockResolvedValueOnce({ rows: [] });
    await expect(findTrustedDevice(1, "fp-other")).resolves.toBeNull();
  });

  it("upsertTrustedDevice demotes peers then writes the INSERT ON CONFLICT with request ip/geo", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 }) // demote peers (is_current = FALSE)
      .mockResolvedValueOnce({ rowCount: 1 }); // UPSERT
    const { upsertTrustedDevice } = await import("../../../../src/shared/device/trustedDeviceService");
    await upsertTrustedDevice(1, "fp-abc", "9.9.9.9", GEO);

    // First statement: only one "current" device per user.
    const demoteSql = mockQuery.mock.calls[0][0] as string;
    expect(demoteSql).toContain("is_current = FALSE");
    // Second statement: the UPSERT carrying the request ip/geo.
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO trusted_devices"),
      [1, "fp-abc", "9.9.9.9", "45678", "Islamabad", "PK", 33.69, 73.05]
    );
    const sql = mockQuery.mock.calls[1][0] as string;
    expect(sql).toContain("ON CONFLICT (user_id, device_fingerprint)");
    expect(sql).toContain("is_current = TRUE");
  });

  it("upsert with a DEGRADED all-null GeoIP lookup does NOT overwrite stored geo history (Part B)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 }) // demote peers
      .mockResolvedValueOnce({ rowCount: 1 }); // UPSERT
    const GEO_NULL = { lat: null, lon: null, city: null, country: null, asn: null };
    const { upsertTrustedDevice } = await import("../../../../src/shared/device/trustedDeviceService");
    await upsertTrustedDevice(1, "fp-abc", "9.9.9.9", GEO_NULL);

    const sql = mockQuery.mock.calls[1][0] as string;
    // Stored (previously-good) geo is preserved when the new lookup is null.
    expect(sql).toContain("COALESCE(EXCLUDED.last_city, trusted_devices.last_city)");
    expect(sql).toContain("COALESCE(EXCLUDED.last_country, trusted_devices.last_country)");
    expect(sql).toContain("COALESCE(EXCLUDED.last_asn, trusted_devices.last_asn)");
    expect(sql).toContain("COALESCE(EXCLUDED.last_lat, trusted_devices.last_lat)");
    expect(sql).toContain("COALESCE(EXCLUDED.last_lon, trusted_devices.last_lon)");
    // last_ip is NOT geo — it always updates even when the lookup degrades.
    expect(sql).toContain("last_ip = EXCLUDED.last_ip");
    // The null lookup still reaches the DB verbatim (fresh rows may store nulls).
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO trusted_devices"),
      [1, "fp-abc", "9.9.9.9", null, null, null, null, null]
    );
  });

  it("listDevices selects only privacy-safe fields (no raw IP/ASN)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [DEVICE_ROW] });
    const { listDevices } = await import("../../../../src/shared/device/trustedDeviceService");
    await listDevices(1);
    const sql = mockQuery.mock.calls[0][0] as string;
    expect(sql).toContain("last_city");
    expect(sql).toContain("trust_status");
    expect(sql).toContain("is_current");
    // raw identifying data must NOT be exposed to /devices
    expect(sql).not.toContain("last_ip");
    expect(sql).not.toContain("last_asn");
  });

  it("revokeDevice (M4) soft-revokes AND deletes only the device's linked sessions in one transaction", async () => {
    // DEFAULT UPDATE result rowCount 1 -> revoke proceeds through DELETE + COMMIT.
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 1 });
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const { revokeDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    await expect(revokeDevice(1, 5)).resolves.toBe(true);

    // One transaction. First the ownership-guarded soft revoke.
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(txQuery).toHaveBeenCalledWith("BEGIN");
    expect(txQuery).toHaveBeenCalledWith(
      expect.stringContaining("trust_status = 'revoked'"),
      [5, 1]
    );

    // The session delete is scoped to THIS device's links — never a user-wide
    // sessions DELETE (that would sign out every other device too).
    const deleteCall = txQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("DELETE FROM sessions")
    );
    expect(deleteCall).toBeTruthy();
    expect(deleteCall?.[1]).toEqual([5]);
    const deleteSql = deleteCall?.[0] as string;
    expect(deleteSql).toContain(
      "SELECT session_id FROM device_session_links WHERE trusted_device_id = $1"
    );
    expect(deleteSql).not.toContain('"userId"');

    expect(txQuery).toHaveBeenCalledWith("COMMIT");
    expect(txQuery).not.toHaveBeenCalledWith("ROLLBACK");
  });

  it("revokeDevice: non-owning/unknown device -> ROLLBACK + return false, sessions untouched", async () => {
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 0 }); // UPDATE matched no row
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const { revokeDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    await expect(revokeDevice(1, 999)).resolves.toBe(false);

    expect(txQuery).toHaveBeenCalledWith("BEGIN");
    expect(txQuery).toHaveBeenCalledWith(
      expect.stringContaining("trust_status = 'revoked'"),
      [999, 1]
    );
    // No session DELETE was ever attempted for a row we don't own.
    const sessionDelete = txQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("DELETE FROM sessions")
    );
    expect(sessionDelete).toBeUndefined();
    expect(txQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(txQuery).not.toHaveBeenCalledWith("COMMIT");
  });

  it("revokeDevice: cross-device isolation — B's revoke binds trusted_device_id = B, never a user-wide delete", async () => {
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 1 });
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const { revokeDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    // Revoking DEVICE B (id 7) — user 1 also owns device A (id 5).
    await expect(revokeDevice(1, 7)).resolves.toBe(true);

    const deleteCall = txQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("DELETE FROM sessions")
    );
    expect(deleteCall).toBeTruthy();
    // The subquery is permanently bound to the TARGET device id — B's sessions
    // (linked to trusted_device_id=7) go; A's (linked to 5) survive untouched.
    expect((deleteCall?.[0] as string)).toContain(
      "WHERE trusted_device_id = $1"
    );
    expect(deleteCall?.[1]).toEqual([7]);
  });

  it("linkSessionToDevice resolves the session id, upserts the device and records the link idempotently", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: "sess-1" }] }) // session token → id
      .mockResolvedValueOnce({ rowCount: 1 }) // demote peers (is_current = FALSE)
      .mockResolvedValueOnce({ rowCount: 1 }) // trusted_devices UPSERT
      .mockResolvedValueOnce({ rows: [DEVICE_ROW] }) // findTrustedDevice → id 5
      .mockResolvedValueOnce({ rowCount: 1 }); // device_session_links INSERT
    const { linkSessionToDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    await expect(
      linkSessionToDevice(1, "fp-abc", "9.9.9.9", GEO, "raw-session-token")
    ).resolves.toBe(true);

    // Session id resolved from the RAW token (sessions.token is stored unhashed).
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("FROM sessions"),
      ["raw-session-token"]
    );
    // Link INSERT turns the resolved session id into the FK value.
    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("INSERT INTO device_session_links")
    );
    expect(insertCall).toBeTruthy();
    expect((insertCall?.[0] as string)).toContain("ON CONFLICT DO NOTHING");
    expect(insertCall?.[1]).toEqual([5, "sess-1"]);

    // Idempotence: a repeated mint of the SAME session issues the SAME INSERT
    // (UNIQUE(trusted_device_id, session_id) + ON CONFLICT DO NOTHING swallow it).
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: "sess-1" }] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [DEVICE_ROW] })
      .mockResolvedValueOnce({ rowCount: 1 });
    await linkSessionToDevice(1, "fp-abc", "9.9.9.9", GEO, "raw-session-token");

    const linkInserts = mockQuery.mock.calls.filter(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("INSERT INTO device_session_links")
    );
    expect(linkInserts).toHaveLength(2);
    expect(linkInserts[1][1]).toEqual([5, "sess-1"]);
  });

  it("linkSessionToDevice degrades to a silent no-op when the session cannot be resolved", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // session lookup finds nothing
    const { linkSessionToDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    await expect(
      linkSessionToDevice(1, "fp-abc", "9.9.9.9", GEO, "ghost-token")
    ).resolves.toBe(false);

    // No device upsert, no INSERT (the short-circuit fires before anything else).
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(String(mockQuery.mock.calls[0][0])).toContain("FROM sessions");
  });

  it("linkSessionToDevice swallows a DB failure so the caller's 200 survives", async () => {
    mockQuery.mockRejectedValueOnce(new Error("sessions table unreachable"));
    const { linkSessionToDevice } = await import("../../../../src/shared/device/trustedDeviceService");

    await expect(
      linkSessionToDevice(1, "fp-abc", "9.9.9.9", GEO, "raw-session-token")
    ).resolves.toBe(false);
  });

  it("findTravelReference returns the most recent trusted coords peak", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ last_lat: 33.69, last_lon: 73.05, last_seen_at: new Date("2026-01-02") }],
    });
    const { findTravelReference } = await import("../../../../src/shared/device/trustedDeviceService");
    const ref = await findTravelReference(1);
    expect(ref).toEqual({
      lastLat: 33.69,
      lastLon: 73.05,
      lastSeenAt: new Date("2026-01-02"),
    });
  });

  it("issueLoginAlert stores the sha256 hash and returns the raw URL-safe token", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const { issueLoginAlert } = await import("../../../../src/shared/device/trustedDeviceService");
    const raw = await issueLoginAlert(1, "fp-abc");
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(raw.length).toBeGreaterThanOrEqual(32);
    const sql = mockQuery.mock.calls[0][0] as string;
    const params = mockQuery.mock.calls[0][1] as unknown[];
    expect(sql).toContain("INSERT INTO login_alert_tokens");
    expect(params[1]).not.toBe(raw); // only the hash is persisted
  });

  it("getAlertToken / consumeAlertToken round-trip", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [DEVICE_ROW] });
    const { getAlertToken, consumeAlertToken } = await import("../../../../src/shared/device/trustedDeviceService");
    const row = await getAlertToken("raw-token");
    expect(row?.user_id).toBe(1);

    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    await consumeAlertToken(7);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("consumed_at = now()"),
      [7]
    );
  });
});