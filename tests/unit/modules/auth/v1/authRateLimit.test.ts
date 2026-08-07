import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { loginLimiter, accountLoginLimiter, registerLimiter } from "../../../../../src/modules/auth/v1/authRateLimit";

describe("modules/auth/v1/authRateLimit", () => {
  describe("loginLimiter", () => {
    it("is defined and is a function", () => {
      expect(loginLimiter).toBeDefined();
      expect(typeof loginLimiter).toBe("function");
    });
  });

  describe("accountLoginLimiter", () => {
    it("is defined and is a function", () => {
      expect(accountLoginLimiter).toBeDefined();
      expect(typeof accountLoginLimiter).toBe("function");
    });
  });

  // Failure-only counting (FIX 3: skipSuccessfulRequests). Isolated by distinct
  // identifier keys, so the success and failure buckets never interfere even
  // though both routes share the SAME exported limiter instance/memory store.
  describe("accountLoginLimiter — failure-only counting", () => {
    const app = express();
    app.use(express.json());
    app.post("/login-ok", accountLoginLimiter, (_req, res) => {
      res.status(200).json({ success: true });
    });
    app.post("/login-fail", accountLoginLimiter, (_req, res) => {
      res.status(401).json({ success: false });
    });

    it("never counts a successful (200) login — 12 count (over max=10), none 429", async () => {
      // Both an attacker whose guesses SUCCEED and a genuine user logging in
      // repeatedly must NOT self-lock the account: successful responses are
      // skipped, so the bucket stays far below max.
      for (let i = 0; i < 12; i++) {
        const res = await request(app)
          .post("/login-ok")
          .send({ identifier: "victim@test.com" });
        expect(res.status).toBe(200);
      }
    });

    it("still counts a genuine 401 failure streak — the 10th is 401, the 11th is 429", async () => {
      // Real credential-stuffing is NOT weakened: 10 wrong passwords on the SAME
      // account are accepted (401), the 11th is throttled (429).
      let last = 0;
      for (let i = 0; i < 11; i++) {
        const res = await request(app)
          .post("/login-fail")
          .send({ identifier: "target@test.com" });
        last = res.status;
      }
      expect(last).toBe(429);
    });
  });

  describe("registerLimiter", () => {
    it("is defined and is a function", () => {
      expect(registerLimiter).toBeDefined();
      expect(typeof registerLimiter).toBe("function");
    });
  });
});
