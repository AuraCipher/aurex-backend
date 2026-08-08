import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetAllUsersData = vi.fn();
const mockGetUsers = vi.fn();
const mockGetUserDetail = vi.fn();
const mockUnlockUser = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/users/AdminUserService", () => ({
  getAllUsersData: mockGetAllUsersData,
  getUsers: mockGetUsers,
  getUserDetail: mockGetUserDetail,
  unlockUser: mockUnlockUser,
}));

describe("modules/admin/v1/users/AdminUserController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("getAllUsersData returns users data", async () => {
    mockGetAllUsersData.mockResolvedValueOnce([{ id: 1, email: "test" }]);
    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.getAllUsersData(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success", data: expect.any(Array) })
    );
  });

  it("getUsers returns paginated data", async () => {
    mockGetUsers.mockResolvedValueOnce({ users: [], total: 0, page: 1, limit: 10 });
    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.getUsers(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getUserDetail returns 404 when user not found", async () => {
    mockGetUserDetail.mockResolvedValueOnce(null);
    mockReq.params = { id: "999" };
    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.getUserDetail(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  // ── unlockUser (manual support unlock) ───────────────────────────────────

  it("unlockUser returns 200 { success:true } on success (default opts)", async () => {
    mockUnlockUser.mockResolvedValueOnce(true);
    mockReq.params = { id: "7" };
    mockReq.body = {};

    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.unlockUser(mockReq, mockRes, mockNext);

    expect(mockUnlockUser).toHaveBeenCalledWith(7, {});
    expect(mockRes.json).toHaveBeenCalledWith({ success: true });
  });

  it("unlockUser passes through new_password and revoke_sessions", async () => {
    mockUnlockUser.mockResolvedValueOnce(true);
    mockReq.params = { id: "7" };
    mockReq.body = { new_password: "BrandNew123!", revoke_sessions: false };

    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.unlockUser(mockReq, mockRes, mockNext);

    expect(mockUnlockUser).toHaveBeenCalledWith(7, {
      new_password: "BrandNew123!",
      revoke_sessions: false,
    });
  });

  it("unlockUser returns 404 admin_user_not_found when the user does not exist", async () => {
    mockUnlockUser.mockResolvedValueOnce(false);
    mockReq.params = { id: "999" };
    mockReq.body = {};

    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.unlockUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe("admin_user_not_found");
  });

  it("unlockUser returns 400 for an invalid/non-positive user id", async () => {
    mockReq.params = { id: "abc" };
    mockReq.body = {};

    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.unlockUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(mockUnlockUser).not.toHaveBeenCalled();
  });

  it("unlockUser rejects a too-short new_password (400) rather than ignoring it", async () => {
    mockReq.params = { id: "7" };
    mockReq.body = { new_password: "short" };

    const controller = await import("../../../../../../src/modules/admin/v1/users/AdminUserController");
    await controller.unlockUser(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.message).toContain("at least 8");
    expect(mockUnlockUser).not.toHaveBeenCalled();
  });
});
