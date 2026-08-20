import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import {
  loginLimiter,
  accountLoginLimiter,
  registerLimiter,
  phoneStepLimiter,
  phoneNumberLimiter,
  alertConfirmLimiter,
} from "../../../../../src/modules/auth/v1/authRateLimit";

const { mockLogEvent } = vi.hoisted(() => ({ mockLogEvent: vi.fn() }));
vi.mock("../../../../../src/shared/activity-log/service", () => ({
  logEvent: mockLogEvent,
}));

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

  describe("phoneStepLimiter (per-IP, 10/hr)", () => {
    it("allows 10 requests then 429s the 11th WITHOUT reaching the SMS handler", async () => {
      const app = express();
      app.use(express.json());
      let handlerRuns = 0;
      app.post("/register/phone", phoneStepLimiter, (_req, res) => {
        handlerRuns += 1;
        res.status(200).json({ success: true });
      });

      for (let i = 0; i < 10; i++) {
        const res = await request(app)
          .post("/register/phone")
          .send({ phone_number: "+15551112222" });
        expect(res.status).toBe(200);
      }
      expect(handlerRuns).toBe(10);

      // The limiter short-circuits BEFORE the handler, so a 429 can never sit
      // behind a real SMS send (each accepted request = one real send once live).
      const blocked = await request(app)
        .post("/register/phone")
        .send({ phone_number: "+15551112222" });
      expect(blocked.status).toBe(429);
      expect(handlerRuns).toBe(10);
    });
  });

  describe("phoneNumberLimiter (per-number, 3/hr)", () => {
    it("shares one bucket across spellings of the same normalized number — 4th is 429", async () => {
      const app = express();
      app.use(express.json());
      let handlerRuns = 0;
      app.post("/register/phone", phoneNumberLimiter, (_req, res) => {
        handlerRuns += 1;
        res.status(200).json({ success: true });
      });

      // `+1 555-123-4567`, `+15551234567`, `+1(555)1234567` all normalize to the
      // SAME key (matching registrationSessionService.normalizePhone), so they
      // burn one 3/hr bucket together.
      const spellings = ["+1 555-123-4567", "+15551234567", "+1(555)1234567"];
      for (const phone of spellings) {
        const res = await request(app).post("/register/phone").send({ phone_number: phone });
        expect(res.status).toBe(200);
      }
      expect(handlerRuns).toBe(3);

      const blocked = await request(app)
        .post("/register/phone")
        .send({ phone_number: "+1 555 123 4567" });
      expect(blocked.status).toBe(429);
      expect(handlerRuns).toBe(3);
    });

    it("different numbers pass independently (no cross-bucket bleed)", async () => {
      const app = express();
      app.use(express.json());
      app.post("/register/phone", phoneNumberLimiter, (_req, res) => {
        res.status(200).json({ success: true });
      });

      // Exhaust one number's 3/hr bucket, then prove a DIFFERENT number — a fresh
      // `ph:` key — still passes. The store is keyed per normalized phone, so one
      // number being throttled must never bleed into another number.
      const exhaustedNumber = "+14440000001";
      for (let i = 0; i < 3; i++) {
        const res = await request(app)
          .post("/register/phone")
          .send({ phone_number: exhaustedNumber });
        expect(res.status).toBe(200);
      }
      const blocked = await request(app)
        .post("/register/phone")
        .send({ phone_number: exhaustedNumber });
      expect(blocked.status).toBe(429);

      const other = await request(app)
        .post("/register/phone")
        .send({ phone_number: "+14440000002" });
      expect(other.status).toBe(200);
    });

    it("a missing phone_number falls back to the per-IP bucket (3 OK, 4th 429)", async () => {
      const app = express();
      app.use(express.json());
      let handlerRuns = 0;
      app.post("/register/phone", phoneNumberLimiter, (_req, res) => {
        handlerRuns += 1;
        res.status(200).json({ success: true });
      });

      for (let i = 0; i < 3; i++) {
        const res = await request(app)
          .post("/register/phone")
          .send({ registration_session_id: "session" });
        expect(res.status).toBe(200);
      }
      expect(handlerRuns).toBe(3);

      const blocked = await request(app)
        .post("/register/phone")
        .send({ registration_session_id: "session" });
      expect(blocked.status).toBe(429);
      expect(handlerRuns).toBe(3);
    });
  });

  describe("alertConfirmLimiter (per-IP, 5/hr)", () => {
    it("allows 5 confirmations then 429s the 6th", async () => {
      const app = express();
      app.use(express.json());
      app.post("/login/alert/confirm", alertConfirmLimiter, (_req, res) => {
        res.status(200).json({ success: true });
      });

      let last = 0;
      for (let i = 0; i < 6; i++) {
        const res = await request(app)
          .post("/login/alert/confirm")
          .send({ token: "raw", device: "fp" });
        last = res.status;
      }
      expect(last).toBe(429);
    });
  });

  describe("Prompt 19 — custom 429 handlers", () => {
    it("preserves the 429 JSON body and fires login.rate_limited", async () => {
      mockLogEvent.mockClear();
      const app = express();
      app.use(express.json());
      app.post("/login", loginLimiter, (_req, res) => {
        res.status(200).json({ success: true });
      });

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post("/login")
          .send({ identifier: "p19@example.com", password: "x" });
        expect(res.status).toBe(200);
      }

      const blocked = await request(app)
        .post("/login")
        .send({ identifier: "p19@example.com", password: "x" });
      expect(blocked.status).toBe(429);
      // The custom handler replicates the library default send EXACTLY: the
      // existing { success:false, message } body is preserved byte-for-byte.
      expect(blocked.body).toEqual({
        success: false,
        message: "Too many login attempts. Please try again after 15 minutes.",
      });
      expect(mockLogEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: null,
          eventType: "login.rate_limited",
          category: "login",
          outcome: "blocked",
          metadata: { identifier: "p19@example.com" },
        })
      );
    });
  });
});
