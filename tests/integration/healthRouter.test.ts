import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

let app: any;

beforeEach(async () => {
  vi.clearAllMocks();
  app = (await import("../../src/app")).default;
});

describe("Health Router", () => {
  it("GET /health returns 200 with status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.message).toBe("Aurex Backend health");
    expect(res.body.health).toBe("Excellent");
  });
});
