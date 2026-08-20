import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockClientIp = vi.fn();
const mockLookupGeo = vi.fn();
const mockLogEvent = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: mockConnect, end: vi.fn() },
}));
vi.mock("../../../../../src/shared/config/config", () => ({
  config: { trust_proxy: false },
}));
vi.mock("../../../../../src/shared/device/requestIp", () => ({
  clientIp: mockClientIp,
}));
vi.mock("../../../../../src/shared/device/geoService", () => ({
  lookupGeo: mockLookupGeo,
}));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

const ALERT_ROW = {
  id: 1,
  user_id: 1,
  token_hash: "abc",
  device_fingerprint: "fp-abc",
  expires_at: new Date(Date.now() + 600_000),
  consumed_at: null,
  created_at: new Date(),
};

const TRUSTED_DEVICE = {
  id: 5,
  user_id: 1,
  device_fingerprint: "fp-abc",
  first_seen_at: new Date(),
  last_seen_at: new Date(),
  last_ip: "1.1.1.1",
  last_asn: null,
  last_city: "Islamabad",
  last_country: "PK",
  last_lat: 33.69,
  last_lon: 73.05,
  trust_status: "trusted",
  is_current: true,
};

describe("modules/auth/v1/deviceListController", () => {
  let mockNext: any;

  beforeEach(() => {
    mockNext = createMockNext();
    vi.clearAllMocks();
    mockClientIp.mockReturnValue("127.0.0.1");
    mockLookupGeo.mockResolvedValue({ lat: null, lon: null, city: null, country: null, asn: null });
  });

  it("listDevicesController returns the privacy-safe device list", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [TRUSTED_DEVICE] });
    const mres = createMockRes();
    const { listDevicesController } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await listDevicesController(createMockReq({ userId: 1 }), mres, mockNext);
    expect(mres.json).toHaveBeenCalledWith({ success: true, devices: [TRUSTED_DEVICE] });
  });

  it("deleteDeviceController revokes the device AND deletes its linked sessions in one transaction (M4)", async () => {
    // Default rowCount 1 carries the UPDATE through to DELETE + COMMIT.
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 1 });
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const mres = createMockRes();
    const { deleteDeviceController } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await deleteDeviceController(createMockReq({ userId: 1, params: { id: "5" } }), mres, mockNext);
    expect(mres.json).toHaveBeenCalledWith({ success: true });

    // Atomic: BEGIN → ownership-guarded soft revoke → device-scoped sessions
    // DELETE → COMMIT. Old non-transactional behavior is gone.
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(txQuery).toHaveBeenCalledWith("BEGIN");
    expect(txQuery).toHaveBeenCalledWith(
      expect.stringContaining("trust_status = 'revoked'"),
      [5, 1]
    );
    expect(txQuery).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM sessions"),
      [5]
    );
    expect(txQuery).toHaveBeenCalledWith("COMMIT");
    expect(txQuery).not.toHaveBeenCalledWith("ROLLBACK");
  });

  it("deleteDeviceController → 404 device_not_found for someone else's device (transaction rolls back)", async () => {
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 0 }); // UPDATE matched no row
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const mres = createMockRes();
    const { deleteDeviceController } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await deleteDeviceController(createMockReq({ userId: 1, params: { id: "999" } }), mres, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe("device_not_found");
    // No owner row → ROLLBACK, and crucially NO session DELETE was attempted.
    expect(txQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(txQuery).not.toHaveBeenCalledWith("COMMIT");
    const sessionDelete = txQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && c[0].includes("DELETE FROM sessions")
    );
    expect(sessionDelete).toBeUndefined();
  });

  describe("validateAlert — GET /login/alert (validation ONLY, side-effect-free)", () => {
    it("returns requires_confirmation for a valid token and does NOT revoke anything", async () => {
      const svc = await import("../../../../../src/shared/device/trustedDeviceService");
      const spy = vi.spyOn(svc, "processWasNotMeAlert").mockResolvedValue(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [ALERT_ROW] }); // getAlertToken

      const mres = createMockRes();
      const { validateAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await validateAlert(
        createMockReq({ userId: 1, query: { token: "raw", device: "fp-abc" } }),
        mres,
        mockNext
      );

      expect(mres.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, requires_confirmation: true })
      );
      // The GET is the emailed/prefetchable link — it must NEVER trigger the
      // revoke-all transaction (that now lives behind the confirm POST).
      expect(spy).not.toHaveBeenCalled();
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("→ 404 alert_token_invalid for an unknown token", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const mres = createMockRes();
      const { validateAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await validateAlert(
        createMockReq({ userId: 1, query: { token: "unknown", device: "fp-abc" } }),
        mres,
        mockNext
      );
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(404);
      expect(error.code).toBe("alert_token_invalid");
    });

    it("→ 400 alert_token_expired for an expired token", async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ ...ALERT_ROW, expires_at: new Date(Date.now() - 10_000) }],
      });
      const mres = createMockRes();
      const { validateAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await validateAlert(
        createMockReq({ userId: 1, query: { token: "expired", device: "fp-abc" } }),
        mres,
        mockNext
      );
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe("alert_token_expired");
    });

    it("→ 400 alert_token_invalid on device mismatch", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [ALERT_ROW] });
      const mres = createMockRes();
      const { validateAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await validateAlert(
        createMockReq({ userId: 1, query: { token: "raw", device: "fp-other" } }),
        mres,
        mockNext
      );
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe("alert_token_invalid");
    });

    it("→ 409 alert_token_used for a consumed token", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ ...ALERT_ROW, consumed_at: new Date() }] });
      const mres = createMockRes();
      const { validateAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await validateAlert(
        createMockReq({ userId: 1, query: { token: "raw", device: "fp-abc" } }),
        mres,
        mockNext
      );
      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe("alert_token_used");
    });
  });

  describe("confirmAlert — POST /login/alert/confirm (validate + execute)", () => {
    it("executes processWasNotMeAlert exactly once with (user_id, fp, tokenId)", async () => {
      const svc = await import("../../../../../src/shared/device/trustedDeviceService");
      const spy = vi.spyOn(svc, "processWasNotMeAlert").mockResolvedValue(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [ALERT_ROW] }); // getAlertToken

      const mres = createMockRes();
      const { confirmAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await confirmAlert(
        createMockReq({ userId: 1, body: { token: "raw", device: "fp-abc" } }),
        mres,
        mockNext
      );

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith(1, "fp-abc", 1);
      expect(mres.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: true, account_secured: true })
      );
    });

    it("a consumed token is fatal on confirm: 409 and processWasNotMeAlert is NOT called", async () => {
      const svc = await import("../../../../../src/shared/device/trustedDeviceService");
      const spy = vi.spyOn(svc, "processWasNotMeAlert").mockResolvedValue(undefined);
      mockQuery.mockResolvedValueOnce({ rows: [{ ...ALERT_ROW, consumed_at: new Date() }] });

      const mres = createMockRes();
      const { confirmAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await confirmAlert(
        createMockReq({ userId: 1, body: { token: "raw", device: "fp-abc" } }),
        mres,
        mockNext
      );

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe("alert_token_used");
      expect(spy).not.toHaveBeenCalled();
    });

    it("acts once, then a second POST with the same token is rejected (409, no re-execute)", async () => {
      const svc = await import("../../../../../src/shared/device/trustedDeviceService");
      const spy = vi.spyOn(svc, "processWasNotMeAlert").mockResolvedValue(undefined);
      // First confirm sees a fresh token → executes. The second sees the SAME
      // row already consumed (single-use enforced by consumed_at), so it can
      // never re-execute the revoke-all.
      mockQuery
        .mockResolvedValueOnce({ rows: [ALERT_ROW] })
        .mockResolvedValueOnce({ rows: [{ ...ALERT_ROW, consumed_at: new Date() }] });

      const { confirmAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );

      await confirmAlert(
        createMockReq({ userId: 1, body: { token: "raw", device: "fp-abc" } }),
        createMockRes(),
        createMockNext()
      );
      expect(spy).toHaveBeenCalledTimes(1);

      const secondNext = createMockNext();
      await confirmAlert(
        createMockReq({ userId: 1, body: { token: "raw", device: "fp-abc" } }),
        createMockRes(),
        secondNext
      );
      expect(spy).toHaveBeenCalledTimes(1);
      const error = secondNext.mock.calls[0][0];
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe("alert_token_used");
    });

    it("→ 400 alert_token_invalid when the body omits token or device", async () => {
      const mres = createMockRes();
      const { confirmAlert } = await import(
        "../../../../../src/modules/auth/v1/deviceListController"
      );
      await confirmAlert(createMockReq({ userId: 1, body: {} }), mres, mockNext);

      const error = mockNext.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe("alert_token_invalid");
      expect(mockQuery).not.toHaveBeenCalled();
    });
  });

  // ── Prompt 19: activity-log instrumentation ──────────────────────────────

  it("logs device.revoked success on DELETE", async () => {
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 1 });
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const mres = createMockRes();
    const { deleteDeviceController } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await deleteDeviceController(createMockReq({ userId: 1, params: { id: "5" } }), mres, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "device.revoked",
        category: "device",
        outcome: "success",
        metadata: { deviceId: 5 },
      })
    );
  });

  it("logs device.revoked failure on 404", async () => {
    const txQuery = vi.fn().mockResolvedValue({ rowCount: 0 });
    mockConnect.mockResolvedValue({ query: txQuery, release: vi.fn() });
    const mres = createMockRes();
    const { deleteDeviceController } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await deleteDeviceController(createMockReq({ userId: 1, params: { id: "999" } }), mres, mockNext);

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "device.revoked",
        category: "device",
        outcome: "failure",
        metadata: { deviceId: 999 },
      })
    );
  });

  it("logs security.alert_confirmed and device.revoked_all on confirm", async () => {
    const svc = await import("../../../../../src/shared/device/trustedDeviceService");
    vi.spyOn(svc, "processWasNotMeAlert").mockResolvedValue(undefined);
    mockQuery.mockResolvedValueOnce({ rows: [ALERT_ROW] }); // getAlertToken

    const mres = createMockRes();
    const { confirmAlert } = await import(
      "../../../../../src/modules/auth/v1/deviceListController"
    );
    await confirmAlert(
      createMockReq({ userId: 1, body: { token: "raw", device: "fp-abc" } }),
      mres,
      mockNext
    );

    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "security.alert_confirmed",
        category: "security",
        outcome: "success",
        metadata: { device_fingerprint: "fp-abc" },
      })
    );
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 1,
        eventType: "device.revoked_all",
        category: "device",
        outcome: "success",
        metadata: { device_fingerprint: "fp-abc" },
      })
    );
  });
});