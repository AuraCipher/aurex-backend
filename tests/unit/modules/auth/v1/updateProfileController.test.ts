import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";
import { createSampleUser } from "../../../../fixtures/sample-db-rows";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));

describe("modules/auth/v1/updateProfileController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({
      userId: 1,
      body: { first_name: "Updated", last_name: "Name", date_of_birth: "2000-06-15", phone_number: "+921234567890" },
    });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns 401 when userId missing", async () => {
    mockReq.userId = undefined;

    const { updateProfile } = await import("../../../../../src/modules/auth/v1/updateProfileController");
    await updateProfile(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(401);
    expect(error.message).toContain("No user ID found");
  });

  it("returns 200 with updated user", async () => {
    const updatedUser = createSampleUser({ first_name: "Updated", last_name: "Name" });
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [updatedUser] });

    const { updateProfile } = await import("../../../../../src/modules/auth/v1/updateProfileController");
    await updateProfile(mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith({ success: true, user: updatedUser });
  });

  it("returns 404 when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });

    const { updateProfile } = await import("../../../../../src/modules/auth/v1/updateProfileController");
    await updateProfile(mockReq, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(404);
  });

  it("uses COALESCE to keep existing values for null fields", async () => {
    mockReq.body = { first_name: "OnlyFirst" };
    const updatedUser = createSampleUser({ first_name: "OnlyFirst" });
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [updatedUser] });

    const { updateProfile } = await import("../../../../../src/modules/auth/v1/updateProfileController");
    await updateProfile(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("COALESCE"),
      expect.arrayContaining(["OnlyFirst", null, null, null, 1])
    );
  });

  it("sets updated_at to NOW()", async () => {
    const updatedUser = createSampleUser({ first_name: "Test" });
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [updatedUser] });

    const { updateProfile } = await import("../../../../../src/modules/auth/v1/updateProfileController");
    await updateProfile(mockReq, mockRes, mockNext);

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("updated_at = NOW()"),
      expect.any(Array)
    );
  });
});
