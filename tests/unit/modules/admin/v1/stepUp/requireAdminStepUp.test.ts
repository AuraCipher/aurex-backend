import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockGetSession = vi.fn();
const mockHasActive = vi.fn();
vi.mock("../../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: mockGetSession } },
}));
vi.mock("../../../../../../src/modules/admin/v1/stepUp/AdminStepUpService", () => ({
  hasActiveAdminStepUp: mockHasActive,
}));

describe("modules/admin/v1/stepUp/requireAdminStepUp", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  const importMiddleware = async () =>
    await import("../../../../../../src/modules/admin/v1/stepUp/requireAdminStepUp");

  it("401 when the bearer does not resolve to any session", async () => {
    mockGetSession.mockResolvedValueOnce(null);

    const { requireAdminStepUp } = await importMiddleware();
    await requireAdminStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(mockHasActive).not.toHaveBeenCalled();
  });

  it("403 admin_step_up_required when the session has no active marker", async () => {
    mockGetSession.mockResolvedValueOnce({ session: { id: "sess-no-marker" } });
    mockHasActive.mockResolvedValueOnce(false);

    const { requireAdminStepUp } = await importMiddleware();
    await requireAdminStepUp(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.code).toBe("admin_step_up_required");
    expect(mockHasActive).toHaveBeenCalledWith("sess-no-marker");
  });

  it("calls next() when an unexpired marker exists for the session", async () => {
    mockGetSession.mockResolvedValueOnce({ session: { id: "sess-granted" } });
    mockHasActive.mockResolvedValueOnce(true);

    const { requireAdminStepUp } = await importMiddleware();
    await requireAdminStepUp(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledOnce();
    expect(mockNext.mock.calls[0]).toEqual([]); // no error passed
  });
});