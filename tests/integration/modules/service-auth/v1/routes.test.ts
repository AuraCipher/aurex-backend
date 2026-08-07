import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

const mockQuery = vi.fn();
const mockVerify = vi.fn();
const mockSign = vi.fn();

vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

vi.mock("jsonwebtoken", () => ({
  default: { sign: mockSign, verify: mockVerify },
}));

// The token endpoint now derives uid from the verified end-user JWT in
// X-End-User-Token (body uid is ignored). Mock the resolver for the happy path.
const mockResolveEndUserJwt = vi.fn().mockResolvedValue(1);
vi.mock("../../../../../src/modules/service-auth/v1/endUserJwt", () => ({
  resolveEndUserJwt: mockResolveEndUserJwt,
}));

describe("Service Auth Routes Integration", () => {
  let app: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = (await import("../../../../../src/app")).default;
  });

  describe("POST /api/v1/internal/token", () => {
    it("returns 401 without internal API key", async () => {
      const res = await request(app)
        .post("/api/v1/internal/token")
        .send({ uid: 1, scope: "notes:*", tid: "trace-1" });

      expect(res.status).toBe(401);
    });

    it("returns 400 when required fields missing", async () => {
      mockQuery.mockResolvedValue({ rows: [] });
      mockSign.mockReturnValue("mock-token");

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .send({});

      expect(res.status).toBe(400);
    });

    it("returns 401 when end-user JWT missing", async () => {
      mockSign.mockReturnValue("mock-token");
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .send({ scope: "notes:*", tid: "trace-1" });

      expect(res.status).toBe(401);
    });

    it("returns token with verified end-user JWT (body uid ignored)", async () => {
      mockSign.mockReturnValue("mock-token");
      mockQuery.mockResolvedValueOnce({ rowCount: 1 });
      mockResolveEndUserJwt.mockResolvedValue(1);

      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ uid: 999, scope: "notes:*", tid: "trace-1" });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.jti).toBeDefined();
    });
  });

  describe("GET /api/v1/internal/health", () => {
    it("returns health status with valid API key", async () => {
      const res = await request(app)
        .get("/api/v1/internal/health")
        .set("x-internal-api-key", "dev-internal-key");

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.service).toBe("service-auth");
    });

    it("returns 401 without API key", async () => {
      const res = await request(app).get("/api/v1/internal/health");
      expect(res.status).toBe(401);
    });
  });
});
