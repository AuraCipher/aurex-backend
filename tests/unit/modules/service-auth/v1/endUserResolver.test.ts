import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGetSession = vi.fn();
const mockQuery = vi.fn();

vi.mock("../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: mockGetSession } },
}));

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery },
}));

describe("modules/service-auth/v1/endUserJwt (resolveEndUserJwt)", () => {
  let resolveEndUserJwt: (jwt: string, headers: any) => Promise<number>;

  const HEADERS = { "user-agent": "aurex-ai" };

  beforeEach(async () => {
    vi.clearAllMocks();
    const mod = await import("../../../../../src/modules/service-auth/v1/endUserJwt");
    resolveEndUserJwt = mod.resolveEndUserJwt;
  });

  it("returns the int users.id from business_user_id when populated", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "better-uuid", business_user_id: 42 },
    });

    const id = await resolveEndUserJwt("jwt-string", HEADERS);

    expect(id).toBe(42);
    // business_user_id is authoritative — no reverse users lookup required.
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("falls back to users.better_auth_user_id reverse lookup when business_user_id missing", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "better-uuid" }, // no business_user_id
    });
    mockQuery.mockResolvedValue({ rows: [{ id: 7 }] });

    const id = await resolveEndUserJwt("jwt-string", HEADERS);

    expect(id).toBe(7);
    expect(mockQuery).toHaveBeenCalledWith(
      "SELECT id FROM users WHERE better_auth_user_id = $1 LIMIT 1",
      ["better-uuid"]
    );
  });

  it("throws when no session resolves (invalid/expired JWT)", async () => {
    mockGetSession.mockResolvedValue({ user: null });

    await expect(resolveEndUserJwt("expired", HEADERS)).rejects.toThrow(
      "invalid or expired end-user token"
    );
  });

  it("throws when the better-auth user maps to no int users.id", async () => {
    mockGetSession.mockResolvedValue({
      user: { id: "better-uuid" }, // no business_user_id
    });
    mockQuery.mockResolvedValue({ rows: [] }); // reverse lookup finds nothing

    await expect(resolveEndUserJwt("unmapped", HEADERS)).rejects.toThrow(
      "no business user id"
    );
  });
});