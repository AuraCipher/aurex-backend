import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetAllUsersData = vi.fn();
const mockGetUsers = vi.fn();
const mockGetUserDetail = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/users/AdminUserService", () => ({
  getAllUsersData: mockGetAllUsersData,
  getUsers: mockGetUsers,
  getUserDetail: mockGetUserDetail,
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
});
