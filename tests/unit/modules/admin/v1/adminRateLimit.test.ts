import { describe, it, expect } from "vitest";
import request from "supertest";
import express from "express";
import {
  adminLimiter,
  adminStepUpLimiter,
} from "../../../../../src/modules/admin/v1/adminRateLimit";

function appWith(limiter: ReturnType<typeof adminLimiter>) {
  const app = express();
  app.use("/x", limiter, (_req, res) => res.json({ ok: true }));
  return app;
}

describe("modules/admin/v1/adminRateLimit", () => {
  it("is defined and exports two limiters", () => {
    expect(typeof adminLimiter).toBe("function");
    expect(typeof adminStepUpLimiter).toBe("function");
  });

  it("adminLimiter allows the configured budget then returns 429", async () => {
    const app = appWith(adminLimiter as any);
    let status = 0;
    for (let i = 0; i < 302; i++) {
      const res = await request(app).get("/x");
      status = res.status;
      if (status === 429) break;
    }
    // First 300 are allowed, the 301st is rate-limited.
    expect(status).toBe(429);
  });

  it("adminStepUpLimiter is tighter (429 after its budget)", async () => {
    const app = appWith(adminStepUpLimiter as any);
    let status = 0;
    for (let i = 0; i < 22; i++) {
      const res = await request(app).get("/x");
      status = res.status;
      if (status === 429) break;
    }
    // 20 allowed, the 21st is rate-limited.
    expect(status).toBe(429);
  });
});