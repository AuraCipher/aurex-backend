import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

describe("modules/admin/v1/users/AdminUserService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAllUsersData returns all users with limit", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, email: "test@test.com" }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getAllUsersData(10);
    expect(result).toHaveLength(1);
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining("SELECT * FROM users"), [10]);
  });

  it("getUsers returns paginated results with search", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, email: "test@test.com" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ count: "1" }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUsers(1, 10, "test");
    expect(result.users).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
  });

  it("getUserDetail returns user with voice logs", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: "1", email: "test@test.com" }] });
    mockQuery.mockResolvedValueOnce({ rows: [{ success: true, voice_score: 0.9 }] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUserDetail("1");
    expect(result?.user.id).toBe("1");
    expect(result?.voiceLogs).toHaveLength(1);
  });

  it("getUserDetail returns null when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const service = await import("../../../../../../src/modules/admin/v1/users/AdminUserService");
    const result = await service.getUserDetail("999");
    expect(result).toBeNull();
  });
});
