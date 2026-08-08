import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express, { type RequestHandler } from "express";
import request from "supertest";

/**
 * Every limiter must bucket per REAL client IP via the proxy-aware clientIp
 * helper, not the express-rate-limit default req.ip.
 *
 * Why this matters: Express `trust proxy` is left at its default false, so req.ip
 * resolves to the socket peer. Behind a reverse proxy that is the PROXY's address
 * for every user, collapsing the entire fleet into ONE bucket — a single bad
 * actor could then exhaust the budget for everybody.
 *
 * The proof for each limiter: with TRUST_PROXY=1, exhaust the budget for one
 * X-Forwarded-For address until it 429s, then show a DIFFERENT address still gets
 * through. Under the old req.ip keying both addresses share the loopback socket
 * bucket, so the second address would be 429 too.
 */

const savedTrustProxy = process.env.TRUST_PROXY;

let apiLimiter: RequestHandler;
let vaultLimiter: RequestHandler;
let chatLimiter: RequestHandler;
let appControlLimiter: RequestHandler;
let registerLimiter: RequestHandler;
let tokenLimiter: RequestHandler;

beforeAll(async () => {
  // config is frozen at module load, so the flag must be set before importing.
  process.env.TRUST_PROXY = "1";

  const [api, vault, chat, appControl, auth, serviceAuth, config] = await Promise.all([
    import("../../../src/middlewares/apiRateLimit"),
    import("../../../src/modules/vault/v1/vaultRateLimit"),
    import("../../../src/modules/chat/v1/chatRateLimit"),
    import("../../../src/modules/app-control/v1/appControlRateLimit"),
    import("../../../src/modules/auth/v1/authRateLimit"),
    import("../../../src/modules/service-auth/v1/serviceAuthRateLimit"),
    import("../../../src/shared/config/config"),
  ]);

  // Guard the premise of every assertion below.
  expect(config.config.trust_proxy).toBe(true);

  apiLimiter = api.apiLimiter as unknown as RequestHandler;
  vaultLimiter = vault.vaultLimiter as unknown as RequestHandler;
  chatLimiter = chat.chatLimiter as unknown as RequestHandler;
  appControlLimiter = appControl.appControlLimiter as unknown as RequestHandler;
  registerLimiter = auth.registerLimiter as unknown as RequestHandler;
  tokenLimiter = serviceAuth.tokenLimiter as unknown as RequestHandler;
});

afterAll(() => {
  if (savedTrustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = savedTrustProxy;
});

function appWith(limiter: RequestHandler) {
  const app = express();
  app.use(express.json());
  app.post("/x", limiter, (_req, res) => {
    res.status(200).json({ ok: true });
  });
  return app;
}

/** Hammer one forwarded IP until it is throttled. Returns the status seen. */
async function exhaust(
  limiter: RequestHandler,
  ip: string,
  budget: number
): Promise<{ app: express.Express; status: number }> {
  const app = appWith(limiter);
  let status = 0;
  for (let i = 0; i < budget + 2; i++) {
    const res = await request(app).post("/x").set("X-Forwarded-For", ip);
    status = res.status;
    if (status === 429) break;
  }
  return { app, status };
}

/**
 * `budget` only bounds the loop; the assertion is behavioural (a 429 is reached,
 * and an unrelated IP is unaffected), so it does not have to track the exact max.
 */
const cases: { name: string; get: () => RequestHandler; budget: number }[] = [
  { name: "apiLimiter", get: () => apiLimiter, budget: 100 },
  { name: "vaultLimiter", get: () => vaultLimiter, budget: 30 },
  { name: "chatLimiter", get: () => chatLimiter, budget: 60 },
  { name: "appControlLimiter", get: () => appControlLimiter, budget: 30 },
  { name: "registerLimiter", get: () => registerLimiter, budget: 3 },
  { name: "tokenLimiter", get: () => tokenLimiter, budget: 60 },
];

describe("rate limiters key on the proxy-aware client IP", () => {
  let octet = 10;

  for (const testCase of cases) {
    it(`${testCase.name}: one exhausted client IP never throttles another`, async () => {
      // Distinct /24s per case so the shared in-memory stores cannot interact.
      const exhaustedIp = `203.0.113.${octet}`;
      const innocentIp = `198.51.100.${octet}`;
      octet += 1;

      const { app, status } = await exhaust(testCase.get(), exhaustedIp, testCase.budget);
      expect(status).toBe(429);

      // Same socket (loopback), different forwarded client → different bucket.
      const other = await request(app).post("/x").set("X-Forwarded-For", innocentIp);
      expect(other.status).toBe(200);

      // The exhausted client stays throttled — the budget was not simply reset.
      const stillBlocked = await request(app).post("/x").set("X-Forwarded-For", exhaustedIp);
      expect(stillBlocked.status).toBe(429);
    });
  }

  it("a forwarded IP list keys on the FIRST entry (the trusted edge proxy's client)", async () => {
    const app = appWith(appControlLimiter);
    // clientIp takes the first XFF entry, so these two must share one bucket even
    // though the downstream hops differ.
    const first = await request(app).post("/x").set("X-Forwarded-For", "203.0.113.200, 10.0.0.1");
    const second = await request(app).post("/x").set("X-Forwarded-For", "203.0.113.200, 10.9.9.9");
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const remaining = (res: request.Response): number =>
      Number(res.headers["ratelimit-remaining"]);
    expect(remaining(second)).toBe(remaining(first) - 1);
  });
});
