import { describe, it, expect, beforeAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import { config } from "../../../../../src/shared/config/config";

// Keep the route hermetic: mock the DB pool and better-auth session so the
// token controller mints without touching a real database.
const mockQuery = vi.fn().mockResolvedValue({ rowCount: 1 });
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));
vi.mock("../../../../../src/shared/auth/betterAuth", () => ({
  auth: { api: { getSession: vi.fn().mockResolvedValue({ user: { id: "better-uuid", business_user_id: 1 } }) } },
}));

describe("modules/service-auth/v1/serviceAuthRateLimit", () => {
  let app: express.Express;

  beforeAll(async () => {
    const internalRouter = (await import("../../../../../src/modules/service-auth/v1/serviceAuthRoutes")).default;
    app = express();
    app.use(express.json());
    // The internal router declares relative paths (/token, /health); mount it
    // under the same /api/v1/internal prefix used in routes/index.ts.
    app.use("/api/v1/internal", internalRouter);
  });

  it("rate-limits POST /api/v1/internal/token (per IP) -> 429 after the max is exceeded", async () => {
    const max = config.internal_token_rate_limit_max;
    const limiter = (await import("../../../../../src/modules/service-auth/v1/serviceAuthRateLimit")).tokenLimiter;
    expect(limiter).toBeDefined();
    expect(max).toBeGreaterThan(0);

    // Each POST increments the limiter bucket before the controller runs, so
    // the (N+1)th request is rejected with 429 regardless of handler outcome.
    const requests = max + 1;
    let lastStatus = 0;
    for (let i = 0; i < requests; i++) {
      const res = await request(app)
        .post("/api/v1/internal/token")
        .set("x-internal-api-key", "dev-internal-key")
        .set("X-End-User-Token", "mock-user-jwt")
        .send({ scope: "notes:*", tid: `rate-${i}` });
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });

  it("does NOT rate-limit GET /api/v1/internal/health", async () => {
    // /health is registered without the tokenLimiter. More requests than the
    // token limit still return 200 (the limiter never applies here).
    const windows = config.internal_token_rate_limit_max + 1;
    let allHealthOk = true;
    for (let i = 0; i < windows; i++) {
      const res = await request(app)
        .get("/api/v1/internal/health")
        .set("x-internal-api-key", "dev-internal-key");
      if (res.status !== 200) {
        allHealthOk = false;
        break;
      }
    }
    expect(allHealthOk).toBe(true);
  });
});